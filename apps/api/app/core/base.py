from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import DateTime, Numeric, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.types import CHAR, TypeDecorator


class GUID(TypeDecorator):
    """Platform-independent UUID type (CHAR(36) on SQLite, String/UUID-compatible)."""

    impl = CHAR(36)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if isinstance(value, uuid.UUID):
            return str(value)
        return str(uuid.UUID(str(value)))

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if isinstance(value, uuid.UUID):
            return value
        return uuid.UUID(str(value))


MoneyType = Numeric(18, 4)
QuantityType = Numeric(18, 4)
RateType = Numeric(9, 4)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> uuid.UUID:
    return uuid.uuid4()


def to_money(value: Decimal | str | int | None) -> Decimal:
    if value is None:
        return Decimal("0.0000")
    if isinstance(value, float):
        raise TypeError("Float is forbidden for monetary calculations; use Decimal or str.")
    return Decimal(str(value)).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)


class Base(DeclarativeBase):
    pass


class ControlBase(DeclarativeBase):
    pass


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class OrgScopedMixin:
    organization_id: Mapped[uuid.UUID] = mapped_column(GUID(), index=True, nullable=False)


class CurrencyMixin:
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
