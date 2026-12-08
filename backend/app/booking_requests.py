"""StayLocal booking requests: public submission, admin review.

Requires migrate_booking_requests.py to have been run.
For internet deployment add gateway-level rate limiting / bot protection.
"""
from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from .auth import require_admin
from .database import get_db
from .models import Apartment, Reservation

public_router = APIRouter(prefix="/api/public", tags=["StayLocal Booking Requests"])
admin_router = APIRouter(
    prefix="/api/admin/booking-requests",
    tags=["Booking Requests Admin"],
    dependencies=[Depends(require_admin)],
)


def money(value: float | Decimal) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


class BookingRequestCreate(BaseModel):
    apartmentId: int = Field(gt=0)
    guestName: str = Field(min_length=2, max_length=150)
    guestPhone: str = Field(min_length=7, max_length=30)
    guestEmail: str = Field(
        min_length=5,
        max_length=254,
        pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$",
    )
    guestCount: int = Field(ge=1, le=100)
    checkIn: date
    checkOut: date

    @field_validator("guestName", "guestPhone", "guestEmail")
    @classmethod
    def strip_fields(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be empty")
        return value


class PublicBookingRequestResponse(BaseModel):
    id: str
    status: Literal["Pending"]
    message: str


class AdminBookingRequestResponse(BaseModel):
    id: str
    apartmentId: int
    guestName: str
    guestPhone: str
    guestEmail: str
    guestCount: int
    checkIn: date
    checkOut: date
    nightlyPrice: float
    totalPrice: float
    status: Literal["Pending", "Approved", "Rejected"]
    createdAt: datetime
    reviewedAt: datetime | None
    reservationId: str | None


def to_admin_response(row) -> AdminBookingRequestResponse:
    return AdminBookingRequestResponse(
        id=row.id,
        apartmentId=row.apartment_id,
        guestName=row.guest_name,
        guestPhone=row.guest_phone,
        guestEmail=row.guest_email,
        guestCount=row.guest_count,
        checkIn=row.check_in,
        checkOut=row.check_out,
        nightlyPrice=float(row.nightly_price),
        totalPrice=float(row.total_price),
        status=row.status,
        createdAt=row.created_at,
        reviewedAt=row.reviewed_at,
        reservationId=row.reservation_id,
    )


@public_router.post(
    "/booking-requests",
    response_model=PublicBookingRequestResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_booking_request(
    data: BookingRequestCreate, db: Session = Depends(get_db)
):
    if data.checkIn < date.today() or data.checkOut <= data.checkIn:
        raise HTTPException(status_code=422, detail="Select valid future stay dates.")
    if (data.checkOut - data.checkIn).days > 90:
        raise HTTPException(status_code=422, detail="Maximum stay is 90 nights.")

    apartment = db.get(Apartment, data.apartmentId)
    if apartment is None:
        raise HTTPException(status_code=404, detail="Apartment not found.")
    if data.guestCount > apartment.capacity:
        raise HTTPException(status_code=422, detail="Guest count exceeds apartment capacity.")

    conflict = db.scalars(
        select(Reservation).where(
            Reservation.apartment_id == data.apartmentId,
            Reservation.status == "Confirmed",
            Reservation.check_in < data.checkOut,
            Reservation.check_out > data.checkIn,
        ).limit(1)
    ).first()
    if conflict is not None:
        raise HTTPException(status_code=409, detail="Apartment is unavailable for these dates.")

    request_id = str(uuid4())
    nightly = money(apartment.price)
    total = nightly * (data.checkOut - data.checkIn).days
    db.execute(text("""
        INSERT INTO booking_requests (
            id, apartment_id, guest_name, guest_phone, guest_email,
            check_in, check_out, guest_count, nightly_price, total_price, status
        ) VALUES (
            :id, :apartment_id, :guest_name, :guest_phone, :guest_email,
            :check_in, :check_out, :guest_count, :nightly_price, :total_price, 'Pending'
        )
    """), {
        "id": request_id,
        "apartment_id": data.apartmentId,
        "guest_name": data.guestName,
        "guest_phone": data.guestPhone,
        "guest_email": data.guestEmail,
        "check_in": data.checkIn,
        "check_out": data.checkOut,
        "guest_count": data.guestCount,
        "nightly_price": nightly,
        "total_price": total,
    })
    db.commit()
    return PublicBookingRequestResponse(
        id=request_id,
        status="Pending",
        message="Your booking request was received. It is not confirmed yet.",
    )


@admin_router.get("", response_model=list[AdminBookingRequestResponse])
def list_booking_requests(db: Session = Depends(get_db)):
    rows = db.execute(text("""
        SELECT * FROM booking_requests ORDER BY created_at DESC, id DESC
    """)).mappings().all()
    return [to_admin_response(row) for row in rows]


def lock_request(db: Session, request_id: str):
    # Lock request first. All approval/rejection attempts for this request
    # serialize; apartment lock then serializes competing booking creation.
    row = db.execute(text("""
        SELECT * FROM booking_requests WHERE id = :id FOR UPDATE
    """), {"id": request_id}).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Booking request not found.")
    if row.status != "Pending":
        raise HTTPException(status_code=409, detail="Booking request already reviewed.")
    return row


@admin_router.post("/{request_id}/approve", response_model=AdminBookingRequestResponse)
def approve_booking_request(request_id: str, db: Session = Depends(get_db)):
    row = lock_request(db, request_id)
    db.execute(text("SELECT pg_advisory_xact_lock(:id)"), {"id": row.apartment_id})

    apartment = db.get(Apartment, row.apartment_id)
    if apartment is None:
        raise HTTPException(status_code=409, detail="Apartment no longer exists.")
    if row.guest_count > apartment.capacity:
        raise HTTPException(status_code=409, detail="Guest count exceeds current capacity.")
    if row.check_in < date.today():
        raise HTTPException(status_code=409, detail="Check-in date is in the past.")

    conflict = db.scalars(select(Reservation).where(
        Reservation.apartment_id == row.apartment_id,
        Reservation.status == "Confirmed",
        Reservation.check_in < row.check_out,
        Reservation.check_out > row.check_in,
    ).limit(1)).first()
    if conflict is not None:
        raise HTTPException(
            status_code=409,
            detail="Cannot approve: apartment is now booked for these dates.",
        )

    # Preserve the nightly price quoted when request was submitted.
    reservation_id = str(uuid4())
    db.add(Reservation(
        id=reservation_id,
        apartment_id=row.apartment_id,
        guest_name=row.guest_name,
        guest_phone=row.guest_phone,
        guest_email=row.guest_email,
        amount_paid=0,
        check_in=row.check_in,
        check_out=row.check_out,
        status="Confirmed",
        nightly_price=float(row.nightly_price),
        total_price=float(row.total_price),
    ))
    db.flush()
    db.execute(text("""
        UPDATE booking_requests
        SET status = 'Approved', reviewed_at = :reviewed_at,
            reservation_id = :reservation_id
        WHERE id = :id
    """), {
        "reviewed_at": datetime.now(timezone.utc),
        "reservation_id": reservation_id,
        "id": request_id,
    })
    db.commit()
    updated = db.execute(text("SELECT * FROM booking_requests WHERE id = :id"),
                         {"id": request_id}).mappings().one()
    return to_admin_response(updated)


@admin_router.post("/{request_id}/reject", response_model=AdminBookingRequestResponse)
def reject_booking_request(request_id: str, db: Session = Depends(get_db)):
    lock_request(db, request_id)
    db.execute(text("""
        UPDATE booking_requests
        SET status = 'Rejected', reviewed_at = :reviewed_at
        WHERE id = :id
    """), {"id": request_id, "reviewed_at": datetime.now(timezone.utc)})
    db.commit()
    updated = db.execute(text("SELECT * FROM booking_requests WHERE id = :id"),
                         {"id": request_id}).mappings().one()
    return to_admin_response(updated)
