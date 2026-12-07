"""Pydantic response schemas for in-app notifications."""

from pydantic import BaseModel, ConfigDict


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    type: str
    title: str
    body: str | None = None
    link: str | None = None
    read: bool
    read_at: str | None = None
    created_at: str


class NotificationsPageOut(BaseModel):
    items: list[NotificationOut]
    total: int
    unread: int
    page: int
    page_size: int


class UnreadCountOut(BaseModel):
    unread: int


class NotificationActionOut(BaseModel):
    message: str
