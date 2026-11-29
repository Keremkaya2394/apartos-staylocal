
from datetime import date

from sqlalchemy import (
    CheckConstraint,
    Date,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class Apartment(Base):
    __tablename__ = "apartments"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True,
    )

    name: Mapped[str] = mapped_column(
        String(150),
        nullable=False,
    )

    location: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
    )

    price: Mapped[float] = mapped_column(
        Numeric(12, 2, asdecimal=False),
        nullable=False,
    )

    capacity: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )


class Reservation(Base):
    __tablename__ = "reservations"

    __table_args__ = (
        CheckConstraint(
            "check_out > check_in",
            name="ck_reservation_dates",
        ),
        CheckConstraint(
            "status IN ('Confirmed', 'Cancelled')",
            name="ck_reservation_status",
        ),
    )

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
    )

    apartment_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("apartments.id"),
        nullable=False,
        index=True,
    )

    guest_name: Mapped[str] = mapped_column(
        String(150),
        nullable=False,
    )

    # New guest contact fields
    guest_phone: Mapped[str | None] = mapped_column(
        String(30),
        nullable=True,
        default=None,
    )

    guest_email: Mapped[str | None] = mapped_column(
        String(254),
        nullable=True,
        default=None,
    )

    check_in: Mapped[date] = mapped_column(
        Date,
        nullable=False,
    )

    check_out: Mapped[date] = mapped_column(
        Date,
        nullable=False,
    )

    status: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="Confirmed",
    )

    nightly_price: Mapped[float] = mapped_column(
        Numeric(12, 2, asdecimal=False),
        nullable=False,
    )

    total_price: Mapped[float] = mapped_column(
        Numeric(12, 2, asdecimal=False),
        nullable=False,
    )

    # New payment tracking field
    amount_paid: Mapped[float] = mapped_column(
        Numeric(12, 2, asdecimal=False),
        nullable=False,
        default=0,
        server_default="0",
    )


class BusinessSettings(Base):
    __tablename__ = "business_settings"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    business_name: Mapped[str] = mapped_column(
        String(150),
        nullable=False,
        default="ApartOS Property",
    )

    location: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
        default="",
    )

    email: Mapped[str] = mapped_column(
        String(254),
        nullable=False,
        default="",
    )

    phone: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="",
    )

    check_in_time: Mapped[str] = mapped_column(
        String(5),
        nullable=False,
        default="14:00",
    )

    check_out_time: Mapped[str] = mapped_column(
        String(5),
        nullable=False,
        default="11:00",
    )

    description: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="",
    )
