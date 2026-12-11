"""Comprehensive Stage A tests for SEVA-AI in-app notifications."""

from datetime import datetime, timezone

import pytest
from sqlalchemy import delete, select

from app.core import rate_limit as rate_limit_module
from app.core.constants import ACCOUNT_ACTIVE, ACCOUNT_INACTIVE, ACCOUNT_SUSPENDED, ROLE_ADMIN
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.offer import DonationOffer
from app.models.support import Notification
from app.models.user import User
from app.services import notifications
from tests.conftest import (
    ADMIN_EMAIL,
    apply_organization,
    auth_headers,
    create_donation,
    create_need,
    get_or_register,
    get_org_id,
    make_jpeg_bytes,
    verified_org_token,
)


@pytest.fixture()
def isolated_env(clean_orgs):
    """Clear notifications alongside org/need/donation rows for clean per-test assertions."""
    db = SessionLocal()
    try:
        db.execute(delete(Notification))
        db.commit()
    finally:
        db.close()
    yield


def _get_user_by_email(email: str) -> User:
    db = SessionLocal()
    try:
        user = db.scalar(select(User).where(User.email == email))
        assert user is not None
        return user
    finally:
        db.close()


def _list_notifications(client, token: str, **params) -> dict:
    response = client.get("/api/notifications", params=params, headers=auth_headers(token))
    assert response.status_code == 200, response.text
    return response.json()


class TestNotificationCore:
    def test_same_transaction_seq_validation_and_rollback(self, client, isolated_env):
        donor_token = get_or_register(
            client, "stagea.core.d1@example.com", "DonorPass123", "donor", "Core Donor"
        )
        donor = _get_user_by_email("stagea.core.d1@example.com")

        db = SessionLocal()
        try:
            # autoflush=False: multiple notify() calls in one transaction get monotonic seqs.
            n1 = notifications.notify(
                db,
                user_id=donor.id,
                type="test_one",
                title="First in tx",
                link="/donations/1",
            )
            n2 = notifications.notify(
                db,
                user_id=donor.id,
                type="test_two",
                title="Second in tx",
                link="/donations/2",
            )
            n3 = notifications.notify(
                db,
                user_id=donor.id,
                type="test_three",
                title="Third in tx",
                link="/donations/3",
            )
            assert n1 is not None and n2 is not None and n3 is not None
            assert [n1.seq, n2.seq, n3.seq] == [1, 2, 3]

            # Empty / invalid / missing recipients are skipped cleanly without FK error.
            assert (
                notifications.notify(db, user_id="", type="bad", title="Empty user")
                is None
            )
            assert (
                notifications.notify(db, user_id="   ", type="bad", title="Blank user")
                is None
            )
            assert (
                notifications.notify(
                    db,
                    user_id="00000000-0000-0000-0000-000000000000",
                    type="bad",
                    title="Unknown user",
                )
                is None
            )

            # dedupe_if_exists blocks duplicate (user_id, type, link) in same uncommitted tx.
            d_first = notifications.notify(
                db,
                user_id=donor.id,
                type="need_matched",
                title="Match A",
                link="/organizations?need=abc",
                dedupe_if_exists=True,
            )
            d_dup = notifications.notify(
                db,
                user_id=donor.id,
                type="need_matched",
                title="Match A duplicate",
                link="/organizations?need=abc",
                dedupe_if_exists=True,
            )
            assert d_first is not None
            assert d_dup is None

            db.commit()

            # dedupe_if_exists also suppresses post-commit retries on the same entity link.
            d_retry = notifications.notify(
                db,
                user_id=donor.id,
                type="need_matched",
                title="Match A retry",
                link="/organizations?need=abc",
                dedupe_if_exists=True,
            )
            assert d_retry is None

            # Rollback discards queued notifications cleanly.
            notifications.notify(
                db,
                user_id=donor.id,
                type="rolled_back",
                title="Should vanish on rollback",
                link="/donations/999",
            )
            db.rollback()

            rows = db.scalars(
                select(Notification).where(Notification.user_id == donor.id)
            ).all()
            assert [r.type for r in rows] == ["test_one", "test_two", "test_three", "need_matched"]
            assert [r.seq for r in rows] == [1, 2, 3, 4]
        finally:
            db.close()

    def test_notify_admins_targets_only_active_admins(self, client, isolated_env):
        db = SessionLocal()
        try:
            inactive_admin = User(
                email="stagea.inactive.admin@example.com",
                password_hash=hash_password("AdminPass123"),
                full_name="Suspended Admin",
                role=ROLE_ADMIN,
                status=ACCOUNT_SUSPENDED,
            )
            db.add(inactive_admin)
            db.commit()
            db.refresh(inactive_admin)

            created = notifications.notify_admins(
                db,
                type="admin_alert",
                title="Active admin check",
                link="/admin",
            )
            db.commit()

            active_admin = _get_user_by_email(ADMIN_EMAIL)
            recipient_ids = {item.user_id for item in created}
            assert active_admin.id in recipient_ids
            assert inactive_admin.id not in recipient_ids
        finally:
            db.close()

    def test_postgres_dialect_acquires_advisory_xact_lock_sqlite_skips(
        self, client, isolated_env
    ):
        get_or_register(
            client, "stagea.core.lock@example.com", "DonorPass123", "donor", "Lock Donor"
        )
        donor = _get_user_by_email("stagea.core.lock@example.com")

        executed_sql: list[tuple[str, object]] = []

        class _FakeDialect:
            name = "postgresql"

        class _FakeBind:
            dialect = _FakeDialect()

        class _FakeSession:
            bind = _FakeBind()
            new: list[object] = []

            def get(self, model, key):
                return donor if model is User and key == donor.id else None

            def execute(self, stmt, params=None):
                executed_sql.append((str(stmt), params))

            def scalar(self, stmt):
                return 4

            def add(self, obj):
                self.new.append(obj)

        fake_db = _FakeSession()
        created = notifications.notify(
            fake_db,  # type: ignore[arg-type]
            user_id=donor.id,
            type="concurrency_test",
            title="Locked seq",
        )
        assert created is not None
        assert created.seq == 5
        assert len(executed_sql) == 1
        assert "pg_advisory_xact_lock" in executed_sql[0][0]
        assert executed_sql[0][1] == {"ns": 738201, "uid": donor.id}


class TestNotificationApiImprovements:
    def test_unread_count_filter_and_utc_timestamps(self, client, isolated_env):
        assert client.get("/api/notifications/unread-count").status_code == 401

        donor = get_or_register(
            client, "stagea.api.d1@example.com", "DonorPass123", "donor", "API Donor"
        )
        other = get_or_register(
            client, "stagea.api.d2@example.com", "DonorPass123", "donor", "Other Donor"
        )
        donor_user = _get_user_by_email("stagea.api.d1@example.com")

        db = SessionLocal()
        try:
            notifications.notify(db, user_id=donor_user.id, type="a", title="Item 1")
            notifications.notify(db, user_id=donor_user.id, type="b", title="Item 2")
            db.commit()
        finally:
            db.close()

        count_res = client.get("/api/notifications/unread-count", headers=auth_headers(donor))
        assert count_res.status_code == 200
        assert count_res.json() == {"unread": 2}

        other_count = client.get("/api/notifications/unread-count", headers=auth_headers(other))
        assert other_count.status_code == 200
        assert other_count.json() == {"unread": 0}

        page = _list_notifications(client, donor, unread_only=True)
        assert page["total"] == 2
        assert page["unread"] == 2
        assert len(page["items"]) == 2
        for item in page["items"]:
            assert item["created_at"].endswith("Z")
            parsed = datetime.fromisoformat(item["created_at"].replace("Z", "+00:00"))
            assert parsed.tzinfo == timezone.utc
            assert item["read_at"] is None

        first_id = page["items"][0]["id"]
        # Cross-user read denied cleanly.
        assert (
            client.post(
                f"/api/notifications/{first_id}/read", headers=auth_headers(other)
            ).status_code
            == 404
        )
        assert (
            client.post(
                f"/api/notifications/{first_id}/read", headers=auth_headers(donor)
            ).status_code
            == 200
        )

        count_after = client.get("/api/notifications/unread-count", headers=auth_headers(donor))
        assert count_after.json() == {"unread": 1}

        unread_page = _list_notifications(client, donor, unread_only=True)
        assert unread_page["total"] == 1
        assert unread_page["unread"] == 1
        assert [i["id"] for i in unread_page["items"]] == [page["items"][1]["id"]]

        all_page = _list_notifications(client, donor, unread_only=False)
        assert all_page["total"] == 2
        assert all_page["unread"] == 1
        read_item = next(i for i in all_page["items"] if i["id"] == first_id)
        assert read_item["read"] is True
        assert read_item["read_at"] is not None and read_item["read_at"].endswith("Z")


class TestWorkflowNotifications:
    def test_donation_create_and_cancel_with_and_without_offer(
        self, client, admin_token, isolated_env
    ):
        donor = get_or_register(
            client, "stagea.don.d1@example.com", "DonorPass123", "donor", "Donation Donor"
        )
        org_token = verified_org_token(
            client, admin_token, "stagea.don.org1@example.com", "Donation Notify Org"
        )
        assert create_need(client, org_token, title="Need Blankets", category_code="clothing").status_code == 201

        # 1. Creating donation keeps pending status, notifies donor + active admin, no auto-offer.
        created = create_donation(client, donor, title="Warm Coat Box", category_code="clothing")
        assert created.status_code == 201, created.text
        donation_id = created.json()["id"]
        assert created.json()["status"] == "pending"

        donor_notifs = _list_notifications(client, donor)["items"]
        assert any(
            n["type"] == "donation_created" and n["link"] == f"/donations/{donation_id}"
            for n in donor_notifs
        )
        admin_notifs = _list_notifications(client, admin_token, page_size=50)["items"]
        assert any(
            n["type"] == "donation_submitted" and n["link"] == "/admin"
            for n in admin_notifs
        )

        # Cancel while pending succeeds cleanly with zero offer notifications.
        pending_cancel = client.post(
            f"/api/donations/{donation_id}/cancel", headers=auth_headers(donor)
        )
        assert pending_cancel.status_code == 200
        assert pending_cancel.json()["status"] == "cancelled"
        assert not any(
            n["type"] == "offer_withdrawn"
            for n in _list_notifications(client, org_token)["items"]
        )

        # 2. Offered donation cancelled -> withdraws active sent offer + notifies org owner.
        created2 = create_donation(client, donor, title="Second Coat Box", category_code="clothing")
        assert created2.status_code == 201
        donation2_id = created2.json()["id"]

        init = client.post(
            f"/api/offers/initiate/{donation2_id}", headers=auth_headers(donor)
        )
        assert init.status_code == 200
        offer_id = init.json()["offer"]["id"]

        offered_cancel = client.post(
            f"/api/donations/{donation2_id}/cancel", headers=auth_headers(donor)
        )
        assert offered_cancel.status_code == 200
        assert offered_cancel.json()["status"] == "cancelled"

        db = SessionLocal()
        try:
            offer = db.get(DonationOffer, offer_id)
            assert offer is not None
            assert offer.status == "withdrawn"
        finally:
            db.close()

        org_notifs = _list_notifications(client, org_token)["items"]
        assert any(
            n["type"] == "offer_withdrawn" and n["link"] == "/organization/offers"
            for n in org_notifs
        )

    def test_need_create_edit_pause_resume_and_matching_eligibility(
        self, client, admin_token, isolated_env
    ):
        # Org located in Chennai (13.0827, 80.2707).
        org_token = get_or_register(
            client, "stagea.need.org@example.com", "OrgPass12345", "organization", "Need Org"
        )
        assert (
            apply_organization(
                client,
                org_token,
                name="Chennai Relief Org",
                lat="13.0827",
                lng="80.2707",
                consent="true",
            ).status_code
            == 201
        )
        org_id = get_org_id(client, org_token)
        assert client.post(
            f"/api/organizations/admin/{org_id}/verify",
            headers=auth_headers(admin_token),
        ).status_code == 200

        # Eligible Donor A: nearby pending clothing donation (within ~5km)
        donor_a = get_or_register(
            client, "stagea.need.da@example.com", "DonorPass123", "donor", "Nearby Exact"
        )
        assert create_donation(
            client, donor_a, title="Nearby Box 1", category_code="clothing", lat="13.09", lng="80.28", consent="true"
        ).status_code == 201
        # Donor A adds a second pending donation -> should still get only ONE notification per need.
        assert create_donation(
            client, donor_a, title="Nearby Box 2", category_code="clothing", lat="13.09", lng="80.28", consent="true"
        ).status_code == 201

        # Eligible Donor B: related category ("other" <-> "clothing"), no coordinates (neutral).
        donor_b = get_or_register(
            client, "stagea.need.db@example.com", "DonorPass123", "donor", "Related Neutral"
        )
        assert create_donation(
            client, donor_b, title="Related Box 1", category_code="other", consent="false"
        ).status_code == 201

        # Ineligible Donor C: exact category but >1600km away (Delhi).
        donor_c = get_or_register(
            client, "stagea.need.dc@example.com", "DonorPass123", "donor", "Far Away"
        )
        assert create_donation(
            client, donor_c, title="Far Box 1", category_code="clothing", lat="28.6139", lng="77.2090", consent="true"
        ).status_code == 201

        # Ineligible Donor D: unrelated category ("packaged_food").
        donor_d = get_or_register(
            client, "stagea.need.dd@example.com", "DonorPass123", "donor", "Unrelated"
        )
        assert create_donation(
            client, donor_d, title="Unrelated Box", category_code="packaged_food"
        ).status_code == 201

        # Ineligible Donor E: clothing donation created then cancelled (not pending).
        rate_limit_module.reset_rate_limiter()
        donor_e = get_or_register(
            client, "stagea.need.de@example.com", "DonorPass123", "donor", "Cancelled"
        )
        e_res = create_donation(
            client, donor_e, title="Cancelled Box", category_code="clothing", lat="13.08", lng="80.27", consent="true"
        )
        assert e_res.status_code == 201
        assert client.post(
            f"/api/donations/{e_res.json()['id']}/cancel", headers=auth_headers(donor_e)
        ).status_code == 200

        # Org creates active clothing need -> notifies A (once) and B (once); NOT C, D, E.
        need_res = create_need(
            client, org_token, title="Winter Sweaters", category_code="clothing"
        )
        assert need_res.status_code == 201, need_res.text
        need_id = need_res.json()["id"]
        expected_link = f"/organizations?need={need_id}"

        a_matches = [
            n for n in _list_notifications(client, donor_a)["items"] if n["type"] == "need_matched"
        ]
        b_matches = [
            n for n in _list_notifications(client, donor_b)["items"] if n["type"] == "need_matched"
        ]
        assert len(a_matches) == 1 and a_matches[0]["link"] == expected_link
        assert len(b_matches) == 1 and b_matches[0]["link"] == expected_link
        assert not any(
            n["type"] == "need_matched" for n in _list_notifications(client, donor_c)["items"]
        )
        assert not any(
            n["type"] == "need_matched" for n in _list_notifications(client, donor_d)["items"]
        )
        assert not any(
            n["type"] == "need_matched" for n in _list_notifications(client, donor_e)["items"]
        )

        # Org owner and active admin also receive need_published notifications.
        org_published = [
            n
            for n in _list_notifications(client, org_token)["items"]
            if n["type"] == "need_published"
        ]
        admin_published = [
            n
            for n in _list_notifications(client, admin_token, page_size=50)["items"]
            if n["type"] == "need_published"
        ]
        assert len(org_published) == 1 and org_published[0]["link"] == "/organization"
        assert (
            len(admin_published) == 1
            and admin_published[0]["link"] == f"/admin/organizations/{org_id}"
        )

        # Editing the active need does NOT re-notify donors, org owner, or admins.
        patch_res = client.patch(
            f"/api/needs/{need_id}",
            json={"title": "Winter Sweaters Updated", "quantity_required": 30},
            headers=auth_headers(org_token),
        )
        assert patch_res.status_code == 200
        assert len(
            [n for n in _list_notifications(client, donor_a)["items"] if n["type"] == "need_matched"]
        ) == 1
        assert len(
            [n for n in _list_notifications(client, org_token)["items"] if n["type"] in ("need_published", "need_reactivated")]
        ) == 1
        assert len(
            [n for n in _list_notifications(client, admin_token, page_size=50)["items"] if n["type"] in ("need_published", "need_reactivated")]
        ) == 1

        # Pausing does not notify; Donor F creates pending donation while paused; resuming notifies F ONLY.
        assert (
            client.post(
                f"/api/needs/{need_id}/status",
                json={"status": "paused"},
                headers=auth_headers(org_token),
            ).status_code
            == 200
        )
        rate_limit_module.reset_rate_limiter()
        donor_f = get_or_register(
            client, "stagea.need.df@example.com", "DonorPass123", "donor", "New Pending"
        )
        assert create_donation(
            client, donor_f, title="Pending Reactivation Box", category_code="clothing", lat="13.08", lng="80.27", consent="true"
        ).status_code == 201
        assert not any(
            n["type"] == "need_matched" for n in _list_notifications(client, donor_f)["items"]
        )

        assert (
            client.post(
                f"/api/needs/{need_id}/status",
                json={"status": "active"},
                headers=auth_headers(org_token),
            ).status_code
            == 200
        )
        assert len(
            [n for n in _list_notifications(client, donor_a)["items"] if n["type"] == "need_matched"]
        ) == 1
        f_matches = [
            n for n in _list_notifications(client, donor_f)["items"] if n["type"] == "need_matched"
        ]
        assert len(f_matches) == 1 and f_matches[0]["link"] == expected_link

        org_reactivated = [
            n
            for n in _list_notifications(client, org_token)["items"]
            if n["type"] == "need_reactivated"
        ]
        admin_reactivated = [
            n
            for n in _list_notifications(client, admin_token, page_size=50)["items"]
            if n["type"] == "need_reactivated"
        ]
        assert len(org_reactivated) == 1 and org_reactivated[0]["link"] == "/organization"
        assert (
            len(admin_reactivated) == 1
            and admin_reactivated[0]["link"] == f"/admin/organizations/{org_id}"
        )

    def test_org_application_decisions_and_upi_notifications(
        self, client, admin_token, isolated_env
    ):
        org_token = get_or_register(
            client, "stagea.orgflow@example.com", "OrgPass12345", "organization", "Org Flow"
        )
        applied = apply_organization(client, org_token, name="Care Foundation")
        assert applied.status_code == 201
        org_id = get_org_id(client, org_token)

        admin_notifs = _list_notifications(client, admin_token, page_size=50)["items"]
        assert any(
            n["type"] == "org_application_submitted"
            and n["link"] == f"/admin/organizations/{org_id}"
            for n in admin_notifs
        )
        org_notifs = _list_notifications(client, org_token, page_size=50)["items"]
        assert any(
            n["type"] == "org_application_received" and n["link"] == "/organization"
            for n in org_notifs
        )

        # Reject -> org_rejected with reason + safe link.
        rej = client.post(
            f"/api/organizations/admin/{org_id}/reject",
            json={"reason": "Missing registration stamp"},
            headers=auth_headers(admin_token),
        )
        assert rej.status_code == 200
        org_notifs = _list_notifications(client, org_token, page_size=50)["items"]
        rej_notif = next(n for n in org_notifs if n["type"] == "org_rejected")
        assert rej_notif["link"] == "/organization/apply"
        assert "Missing registration stamp" in (rej_notif["body"] or "")
        assert "test_storage" not in (rej_notif["body"] or "")

        # Verify -> org_verified.
        ver = client.post(
            f"/api/organizations/admin/{org_id}/verify",
            headers=auth_headers(admin_token),
        )
        assert ver.status_code == 200
        org_notifs = _list_notifications(client, org_token, page_size=50)["items"]
        assert any(
            n["type"] == "org_verified" and n["link"] == "/organization"
            for n in org_notifs
        )

        # UPI setup -> admin notified; reject -> org notified; approve -> org notified.
        assert (
            client.post(
                "/api/payments/setup",
                data={"upi_id": "carefoundation@okbank"},
                headers=auth_headers(org_token),
            ).status_code
            == 201
        )
        assert any(
            n["type"] == "upi_setup_submitted" and n["link"] == "/admin/payments?tab=upi"
            for n in _list_notifications(client, admin_token, page_size=50)["items"]
        )
        assert (
            client.post(
                f"/api/organizations/admin/{org_id}/upi-reject",
                json={"reason": "Incorrect handle"},
                headers=auth_headers(admin_token),
            ).status_code
            == 200
        )
        org_notifs = _list_notifications(client, org_token, page_size=50)["items"]
        upi_rej = next(n for n in org_notifs if n["type"] == "upi_rejected")
        assert upi_rej["link"] == "/organization/payments"
        assert "Incorrect handle" in (upi_rej["body"] or "")

        # Resubmit corrected UPI details -> pending_approval -> admin approves.
        assert (
            client.post(
                "/api/payments/setup",
                data={"upi_id": "carefoundation.verified@okbank"},
                headers=auth_headers(org_token),
            ).status_code
            == 201
        )
        assert (
            client.post(
                f"/api/organizations/admin/{org_id}/upi-approve",
                headers=auth_headers(admin_token),
            ).status_code
            == 200
        )
        org_notifs = _list_notifications(client, org_token, page_size=50)["items"]
        assert any(
            n["type"] == "upi_approved" and n["link"] == "/organization/payments"
            for n in org_notifs
        )

        # Suspend -> org_suspended with reason.
        sus = client.post(
            f"/api/organizations/admin/{org_id}/suspend",
            json={"reason": "Compliance review"},
            headers=auth_headers(admin_token),
        )
        assert sus.status_code == 200
        org_notifs = _list_notifications(client, org_token, page_size=50)["items"]
        sus_notif = next(n for n in org_notifs if n["type"] == "org_suspended")
        assert sus_notif["link"] == "/organization"
        assert "Compliance review" in (sus_notif["body"] or "")

    def test_payment_verification_notifies_donor_and_org_without_leaking_receipt(
        self, client, admin_token, isolated_env
    ):
        donor = get_or_register(
            client, "stagea.pay.d1@example.com", "DonorPass123", "donor", "Pay Donor"
        )
        org_token = verified_org_token(
            client, admin_token, "stagea.pay.org@example.com", "Pay Receiving Org"
        )
        org_id = get_org_id(client, org_token)
        assert (
            client.post(
                "/api/payments/setup",
                data={"upi_id": "payorg@okbank"},
                headers=auth_headers(org_token),
            ).status_code
            == 201
        )
        assert (
            client.post(
                f"/api/organizations/admin/{org_id}/upi-approve",
                headers=auth_headers(admin_token),
            ).status_code
            == 200
        )
        assert create_need(client, org_token, title="Rice Bags", category_code="grains_rice").status_code == 201
        donation_id = create_donation(
            client, donor, title="Rice Contribution", category_code="grains_rice", unit="kg"
        ).json()["id"]
        offer_id = client.post(
            f"/api/offers/initiate/{donation_id}", headers=auth_headers(donor)
        ).json()["offer"]["id"]
        assert (
            client.post(
                f"/api/offers/{offer_id}/accept", headers=auth_headers(org_token)
            ).status_code
            == 200
        )

        # Submit payment 1 -> reject.
        p1 = client.post(
            "/api/payments",
            data={
                "organization_id": org_id,
                "donation_id": donation_id,
                "transaction_reference": "UTR111222333",
                "amount": "500",
            },
            files={"receipt": ("receipt1.jpg", make_jpeg_bytes(), "image/jpeg")},
            headers=auth_headers(donor),
        )
        assert p1.status_code == 201, p1.text
        p1_id = p1.json()["id"]
        assert any(
            n["type"] == "payment_submitted" and n["link"] == "/admin/payments"
            for n in _list_notifications(client, admin_token, page_size=50)["items"]
        )
        assert (
            client.post(
                f"/api/payments/admin/{p1_id}/reject",
                json={"reason": "Amount mismatch"},
                headers=auth_headers(admin_token),
            ).status_code
            == 200
        )
        donor_notifs = _list_notifications(client, donor, page_size=50)["items"]
        rej = next(n for n in donor_notifs if n["type"] == "payment_rejected")
        assert rej["link"] == f"/donations/{donation_id}"
        assert "Amount mismatch" in (rej["body"] or "")
        assert not any(
            n["type"] == "payment_received"
            for n in _list_notifications(client, org_token, page_size=50)["items"]
        )

        # Submit payment 2 -> verify -> donor gets payment_verified AND org gets payment_received.
        p2 = client.post(
            "/api/payments",
            data={
                "organization_id": org_id,
                "donation_id": donation_id,
                "transaction_reference": "UTR999888777",
                "amount": "750",
            },
            files={"receipt": ("receipt2.jpg", make_jpeg_bytes(), "image/jpeg")},
            headers=auth_headers(donor),
        )
        assert p2.status_code == 201
        p2_id = p2.json()["id"]
        assert (
            client.post(
                f"/api/payments/admin/{p2_id}/verify",
                headers=auth_headers(admin_token),
            ).status_code
            == 200
        )

        donor_notifs = _list_notifications(client, donor, page_size=50)["items"]
        ver = next(n for n in donor_notifs if n["type"] == "payment_verified")
        assert ver["link"] == f"/donations/{donation_id}"

        org_notifs = _list_notifications(client, org_token, page_size=50)["items"]
        rec = next(n for n in org_notifs if n["type"] == "payment_received")
        assert rec["link"] == "/organization/payments"
        assert "UTR999888777" in (rec["title"] + " " + (rec["body"] or ""))
        assert "test_storage" not in (rec["body"] or "")
        assert "receipt" not in (rec["body"] or "").lower()

    def test_offer_completion_separate_role_links_and_admin_initiate(
        self, client, admin_token, isolated_env
    ):
        donor = get_or_register(
            client, "stagea.comp.d1@example.com", "DonorPass123", "donor", "Completion Donor"
        )
        org_token = verified_org_token(
            client, admin_token, "stagea.comp.org@example.com", "Completion Org"
        )
        assert create_need(client, org_token, title="Blanket Drive", category_code="clothing").status_code == 201
        donation_id = create_donation(
            client, donor, title="Blanket Bundle", category_code="clothing"
        ).json()["id"]

        # Admin can initiate an offer per require_roles(ROLE_DONOR, ROLE_ADMIN).
        init = client.post(
            f"/api/offers/initiate/{donation_id}", headers=auth_headers(admin_token)
        )
        assert init.status_code == 200, init.text
        offer_id = init.json()["offer"]["id"]

        assert (
            client.post(
                f"/api/offers/{offer_id}/accept", headers=auth_headers(org_token)
            ).status_code
            == 200
        )
        assert (
            client.post(
                f"/api/offers/{offer_id}/pickup",
                json={
                    "pickup_date": "2027-01-15",
                    "pickup_window_start": "2027-01-15T10:00:00",
                    "pickup_window_end": "2027-01-15T12:00:00",
                },
                headers=auth_headers(org_token),
            ).status_code
            == 200
        )
        assert (
            client.post(
                f"/api/offers/{offer_id}/picked-up", headers=auth_headers(org_token)
            ).status_code
            == 200
        )
        assert (
            client.post(
                f"/api/offers/{offer_id}/complete",
                json={"quantity_received": 5},
                headers=auth_headers(org_token),
            ).status_code
            == 200
        )

        donor_comp = next(
            n
            for n in _list_notifications(client, donor, page_size=50)["items"]
            if n["type"] == "donation_completed"
        )
        org_comp = next(
            n
            for n in _list_notifications(client, org_token, page_size=50)["items"]
            if n["type"] == "donation_completed"
        )
        assert donor_comp["link"] == f"/donations/{donation_id}"
        assert org_comp["link"] == "/organization/offers"

    def test_offer_completion_notifies_active_admins_only_once_with_details(
        self, client, admin_token, isolated_env, monkeypatch
    ):
        from app.services import pickup as pickup_service

        db = SessionLocal()
        extra_admin_ids: list[str] = []
        try:
            second_active_admin = User(
                email="stagea.comp.admin2@example.com",
                password_hash=hash_password("AdminPass123"),
                full_name="Second Active Admin",
                role=ROLE_ADMIN,
                status=ACCOUNT_ACTIVE,
            )
            inactive_admin = User(
                email="stagea.comp.admin.inactive@example.com",
                password_hash=hash_password("AdminPass123"),
                full_name="Inactive Admin",
                role=ROLE_ADMIN,
                status=ACCOUNT_INACTIVE,
            )
            suspended_admin = User(
                email="stagea.comp.admin.suspended@example.com",
                password_hash=hash_password("AdminPass123"),
                full_name="Suspended Admin",
                role=ROLE_ADMIN,
                status=ACCOUNT_SUSPENDED,
            )
            db.add_all([second_active_admin, inactive_admin, suspended_admin])
            db.commit()
            for row in (second_active_admin, inactive_admin, suspended_admin):
                db.refresh(row)
                extra_admin_ids.append(row.id)
        finally:
            db.close()

        try:
            donor = get_or_register(
                client, "stagea.comp.d2@example.com", "DonorPass123", "donor", "Admin Notify Donor"
            )
            org_token = verified_org_token(
                client, admin_token, "stagea.comp.org2@example.com", "Seva Care Ashram"
            )
            assert (
                create_need(client, org_token, title="Grain Drive", category_code="grains_rice").status_code
                == 201
            )
            created_donation = create_donation(
                client,
                donor,
                title="Basmati Rice Sacks",
                category_code="grains_rice",
                quantity="12",
                unit="kg",
            ).json()
            donation_id = created_donation["id"]
            donation_ref = created_donation["reference"]

            init = client.post(
                f"/api/offers/initiate/{donation_id}", headers=auth_headers(donor)
            )
            assert init.status_code == 200, init.text
            offer_id = init.json()["offer"]["id"]

            assert (
                client.post(
                    f"/api/offers/{offer_id}/accept", headers=auth_headers(org_token)
                ).status_code
                == 200
            )
            assert (
                client.post(
                    f"/api/offers/{offer_id}/pickup",
                    json={
                        "pickup_date": "2027-01-16",
                        "pickup_window_start": "2027-01-16T10:00:00",
                        "pickup_window_end": "2027-01-16T12:00:00",
                    },
                    headers=auth_headers(org_token),
                ).status_code
                == 200
            )
            assert (
                client.post(
                    f"/api/offers/{offer_id}/picked-up", headers=auth_headers(org_token)
                ).status_code
                == 200
            )

            # Invalid completion attempt (quantity exceeds donated amount) must not notify anyone.
            invalid = client.post(
                f"/api/offers/{offer_id}/complete",
                json={"quantity_received": 99},
                headers=auth_headers(org_token),
            )
            assert invalid.status_code == 422
            admin_before = [
                n
                for n in _list_notifications(client, admin_token, page_size=50)["items"]
                if n["type"] == "donation_completed"
            ]
            assert admin_before == []

            # Failed DB action inside completion transaction must roll back admin notifications too.
            def _boom(*args, **kwargs):
                raise RuntimeError("simulated audit failure")

            monkeypatch.setattr(pickup_service, "log_audit", _boom)
            with pytest.raises(RuntimeError, match="simulated audit failure"):
                client.post(
                    f"/api/offers/{offer_id}/complete",
                    json={"quantity_received": 10},
                    headers=auth_headers(org_token),
                )
            monkeypatch.undo()

            db = SessionLocal()
            try:
                rolled_back = db.scalars(
                    select(Notification).where(Notification.type == "donation_completed")
                ).all()
                assert rolled_back == []
            finally:
                db.close()

            # Valid completion succeeds and notifies donor, org owner, and every active admin once.
            completed = client.post(
                f"/api/offers/{offer_id}/complete",
                json={"quantity_received": 10},
                headers=auth_headers(org_token),
            )
            assert completed.status_code == 200, completed.text

            second_admin_login = client.post(
                "/api/auth/login",
                json={"email": "stagea.comp.admin2@example.com", "password": "AdminPass123"},
            )
            assert second_admin_login.status_code == 200
            second_admin_token = second_admin_login.json()["access_token"]

            for tok in (admin_token, second_admin_token):
                admin_comp = [
                    n
                    for n in _list_notifications(client, tok, page_size=50)["items"]
                    if n["type"] == "donation_completed"
                ]
                assert len(admin_comp) == 1
                item = admin_comp[0]
                assert item["title"] == "Donation completed: Basmati Rice Sacks"
                assert item["link"] == "/admin"
                body = item["body"] or ""
                assert donation_ref in body
                assert "Basmati Rice Sacks" in body
                assert "10 kg" in body
                assert "Seva Care Ashram" in body

            donor_comp = [
                n
                for n in _list_notifications(client, donor, page_size=50)["items"]
                if n["type"] == "donation_completed"
            ]
            org_comp = [
                n
                for n in _list_notifications(client, org_token, page_size=50)["items"]
                if n["type"] == "donation_completed"
            ]
            assert len(donor_comp) == 1
            assert len(org_comp) == 1

            # Inactive/suspended admins never receive completion notifications.
            db = SessionLocal()
            try:
                inactive_rows = db.scalars(
                    select(Notification).where(
                        Notification.user_id.in_([extra_admin_ids[1], extra_admin_ids[2]])
                    )
                ).all()
                assert inactive_rows == []
            finally:
                db.close()

            # Retried completion fails cleanly with 409 and sends zero duplicate notifications.
            retry = client.post(
                f"/api/offers/{offer_id}/complete",
                json={"quantity_received": 10},
                headers=auth_headers(org_token),
            )
            assert retry.status_code == 409
            assert (
                len(
                    [
                        n
                        for n in _list_notifications(client, admin_token, page_size=50)["items"]
                        if n["type"] == "donation_completed"
                    ]
                )
                == 1
            )
            assert (
                len(
                    [
                        n
                        for n in _list_notifications(client, donor, page_size=50)["items"]
                        if n["type"] == "donation_completed"
                    ]
                )
                == 1
            )
            assert (
                len(
                    [
                        n
                        for n in _list_notifications(client, org_token, page_size=50)["items"]
                        if n["type"] == "donation_completed"
                    ]
                )
                == 1
            )
        finally:
            db = SessionLocal()
            try:
                db.execute(delete(Notification).where(Notification.user_id.in_(extra_admin_ids)))
                db.execute(delete(User).where(User.id.in_(extra_admin_ids)))
                db.commit()
            finally:
                db.close()
