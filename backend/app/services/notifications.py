"""In-app notification service (§7 — in-app ONLY, no email/SMS/push).

Notifications are created transactionally alongside the workflow that causes
them: callers invoke `notify` inside their transaction so a rollback removes
the notification too.
"""

import logging
from datetime import datetime, timezone

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.constants import ACCOUNT_ACTIVE, ROLE_ADMIN
from app.models.support import Notification
from app.models.user import User

logger = logging.getLogger(__name__)


def utc_now_naive() -> datetime:
    """Return current UTC time as a naive datetime matching DB DateTime columns."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def to_utc_iso(value: datetime | None) -> str | None:
    """Serialize a naive-UTC or timezone-aware datetime as ISO 8601 UTC (ending in Z)."""
    if value is None:
        return None
    aware = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
    return aware.isoformat().replace("+00:00", "Z")


def notify(
    db: Session,
    *,
    user_id: str,
    type: str,
    title: str,
    body: str | None = None,
    link: str | None = None,
    dedupe_if_exists: bool = False,
) -> Notification | None:
    """Queue one notification inside the caller's transaction, with a
    per-user monotonic seq for stable ordering.

    Safely ignores empty or missing user IDs instead of raising a foreign-key error.
    """
    normalized_user_id = user_id.strip() if isinstance(user_id, str) else ""
    if not normalized_user_id:
        logger.warning("Skipping notification %r: empty user_id", type)
        return None

    if db.get(User, normalized_user_id) is None:
        logger.warning("Skipping notification %r: unknown user_id=%s", type, normalized_user_id)
        return None

    clean_type = type[:40]
    clean_title = title[:150]
    clean_body = body[:2000] if body else None
    clean_link = link[:255] if link else None

    if dedupe_if_exists:
        for obj in db.new:
            if (
                isinstance(obj, Notification)
                and obj.user_id == normalized_user_id
                and obj.type == clean_type
                and obj.link == clean_link
            ):
                return None
        link_filter = (
            Notification.link.is_(None)
            if clean_link is None
            else Notification.link == clean_link
        )
        existing_id = db.scalar(
            select(Notification.id)
            .where(
                Notification.user_id == normalized_user_id,
                Notification.type == clean_type,
                link_filter,
            )
            .limit(1)
        )
        if existing_id is not None:
            return None

    # On PostgreSQL, serialize per-user seq allocation within the caller's
    # transaction so concurrent requests notifying the same user cannot read
    # the same MAX(seq). SQLite already serializes write transactions.
    dialect_name = db.bind.dialect.name if db.bind is not None else ""
    if dialect_name == "postgresql":
        db.execute(
            text("SELECT pg_advisory_xact_lock(:ns, hashtext(:uid))"),
            {"ns": 738201, "uid": normalized_user_id},
        )

    # SessionLocal uses autoflush=False, so include pending Notifications in db.new
    # alongside committed DB rows to prevent seq collisions within one transaction.
    pending_max = max(
        (
            obj.seq
            for obj in db.new
            if isinstance(obj, Notification) and obj.user_id == normalized_user_id
        ),
        default=0,
    )
    db_max = (
        db.scalar(
            select(func.coalesce(func.max(Notification.seq), 0)).where(
                Notification.user_id == normalized_user_id
            )
        )
        or 0
    )
    next_seq = max(db_max, pending_max) + 1

    notification = Notification(
        user_id=normalized_user_id,
        type=clean_type,
        title=clean_title,
        body=clean_body,
        link=clean_link,
        seq=next_seq,
    )
    db.add(notification)
    return notification


def notify_admins(
    db: Session,
    *,
    type: str,
    title: str,
    body: str | None = None,
    link: str | None = None,
    dedupe_if_exists: bool = False,
) -> list[Notification]:
    """Queue a notification for every active administrator inside the caller's transaction."""
    admin_ids = db.scalars(
        select(User.id)
        .where(User.role == ROLE_ADMIN, User.status == ACCOUNT_ACTIVE)
        .order_by(User.id.asc())
    ).all()
    created: list[Notification] = []
    for admin_id in admin_ids:
        item = notify(
            db,
            user_id=admin_id,
            type=type,
            title=title,
            body=body,
            link=link,
            dedupe_if_exists=dedupe_if_exists,
        )
        if item is not None:
            created.append(item)
    return created


def unread_count_for_user(db: Session, user_id: str) -> int:
    """Return the number of unread notifications for a user."""
    return (
        db.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        )
        or 0
    )


def list_for_user(
    db: Session,
    user_id: str,
    *,
    page: int,
    page_size: int,
    unread_only: bool = False,
) -> dict:
    conditions = [Notification.user_id == user_id]
    if unread_only:
        conditions.append(Notification.read_at.is_(None))

    total = db.scalar(select(func.count()).select_from(Notification).where(*conditions)) or 0
    unread = unread_count_for_user(db, user_id)
    rows = db.scalars(
        select(Notification)
        .where(*conditions)
        .order_by(Notification.created_at.desc(), Notification.seq.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return {
        "items": [
            {
                "id": n.id,
                "type": n.type,
                "title": n.title,
                "body": n.body,
                "link": n.link,
                "read": n.read_at is not None,
                "read_at": to_utc_iso(n.read_at),
                "created_at": to_utc_iso(n.created_at),
            }
            for n in rows
        ],
        "total": total,
        "unread": unread,
        "page": page,
        "page_size": page_size,
    }
