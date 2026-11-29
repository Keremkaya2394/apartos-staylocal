from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
)
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import Base, engine, get_db
from .models import Apartment, BusinessSettings, Reservation
from .auth import router as auth_router, require_admin
from .payment_history import router as payment_router, sync_legacy_payment


DEFAULT_BUSINESS_SETTINGS = {
    "businessName": "ApartOS Property",
    "location": "",
    "email": "",
    "phone": "",
    "checkInTime": "14:00",
    "checkOutTime": "11:00",
    "description": "",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="ApartOS + StayLocal API",
    description="Apartment management and booking platform",
    version="1.8.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Login endpoints remain public; /api/auth/me checks its token.
app.include_router(auth_router)
app.include_router(payment_router)

# --------------------------------
# Pydantic schemas
# --------------------------------

class ApartmentCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    location: str = Field(min_length=1, max_length=200)
    price: float = Field(gt=0)
    capacity: int = Field(gt=0)


class ApartmentResponse(ApartmentCreate):
    id: int

    model_config = ConfigDict(from_attributes=True)


class ReservationCreate(BaseModel):
    apartmentId: int = Field(gt=0)
    guestName: str = Field(min_length=1, max_length=150)
    checkIn: date
    checkOut: date
    guestPhone: str | None = Field(default=None, max_length=30)
    guestEmail: str | None = Field(default=None, max_length=254)
    amountPaid: Decimal | None = Field(default=None, ge=0, decimal_places=2)

    @field_validator("guestPhone", "guestEmail")
    @classmethod
    def clean_optional_contact(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip() or None


class ReservationResponse(BaseModel):
    id: str
    apartmentId: int
    guestName: str
    checkIn: date
    checkOut: date
    status: Literal["Confirmed", "Cancelled"]
    nightlyPrice: float
    totalPrice: float
    guestPhone: str | None = None
    guestEmail: str | None = None
    amountPaid: float = 0
    remainingBalance: float = 0
    paymentStatus: Literal["Unpaid", "Partial", "Paid"] = "Unpaid"


class BusinessSettingsSchema(BaseModel):
    businessName: str = Field(min_length=1, max_length=150)
    location: str = Field(default="", max_length=200)
    email: str = Field(default="", max_length=254)
    phone: str = Field(default="", max_length=30)

    checkInTime: str = Field(
        default="14:00",
        pattern=r"^([01]\d|2[0-3]):[0-5]\d$",
    )

    checkOutTime: str = Field(
        default="11:00",
        pattern=r"^([01]\d|2[0-3]):[0-5]\d$",
    )

    description: str = Field(default="", max_length=5000)

    @field_validator("businessName")
    @classmethod
    def validate_business_name(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("Business name cannot be empty.")

        return value


def money(value: float | Decimal) -> Decimal:
    return Decimal(str(value)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )


def validate_paid(amount: Decimal, total: Decimal) -> None:
    if amount < 0 or amount > total:
        raise HTTPException(
            status_code=422,
            detail="Amount paid must be between zero and the total price.",
        )


def reservation_response(
    reservation: Reservation,
) -> ReservationResponse:
    total = money(reservation.total_price)
    paid = money(reservation.amount_paid or 0)
    remaining = max(Decimal("0.00"), total - paid)
    payment_status = (
        "Unpaid" if paid == 0
        else "Paid" if remaining == 0
        else "Partial"
    )

    return ReservationResponse(
        id=reservation.id,
        apartmentId=reservation.apartment_id,
        guestName=reservation.guest_name,
        checkIn=reservation.check_in,
        checkOut=reservation.check_out,
        status=reservation.status,
        nightlyPrice=reservation.nightly_price,
        totalPrice=reservation.total_price,
        guestPhone=reservation.guest_phone,
        guestEmail=reservation.guest_email,
        amountPaid=float(paid),
        remainingBalance=float(remaining),
        paymentStatus=payment_status,
    )


def settings_response(
    settings: BusinessSettings,
) -> BusinessSettingsSchema:
    return BusinessSettingsSchema(
        businessName=settings.business_name,
        location=settings.location,
        email=settings.email,
        phone=settings.phone,
        checkInTime=settings.check_in_time,
        checkOutTime=settings.check_out_time,
        description=settings.description,
    )


# --------------------------------
# General endpoints
# --------------------------------

@app.get("/")
def root():
    return {
        "message": "Welcome to ApartOS API",
        "version": "1.8.0",
        "status": "running",
    }


@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "service": "ApartOS Backend",
    }


# --------------------------------
# Apartment endpoints
# --------------------------------

@app.get(
    "/api/apartments",
    dependencies=[Depends(require_admin)],
    response_model=list[ApartmentResponse],
)
def get_apartments(db: Session = Depends(get_db)):
    return db.scalars(
        select(Apartment).order_by(Apartment.id)
    ).all()


@app.post(
    "/api/apartments",
    dependencies=[Depends(require_admin)],
    response_model=ApartmentResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_apartment(
    data: ApartmentCreate,
    db: Session = Depends(get_db),
):
    apartment = Apartment(**data.model_dump())

    db.add(apartment)
    db.commit()
    db.refresh(apartment)

    return apartment


@app.put(
    "/api/apartments/{apartment_id}",
    dependencies=[Depends(require_admin)],
    response_model=ApartmentResponse,
)
def update_apartment(
    apartment_id: int,
    data: ApartmentCreate,
    db: Session = Depends(get_db),
):
    apartment = db.get(Apartment, apartment_id)

    if apartment is None:
        raise HTTPException(
            status_code=404,
            detail="Apartment not found",
        )

    for key, value in data.model_dump().items():
        setattr(apartment, key, value)

    db.commit()
    db.refresh(apartment)

    return apartment


@app.delete(
    "/api/apartments/{apartment_id}",
    dependencies=[Depends(require_admin)],
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_apartment(
    apartment_id: int,
    db: Session = Depends(get_db),
):
    apartment = db.get(Apartment, apartment_id)

    if apartment is None:
        raise HTTPException(
            status_code=404,
            detail="Apartment not found",
        )

    existing_reservation = db.scalars(
        select(Reservation).where(
            Reservation.apartment_id == apartment_id
        ).limit(1)
    ).first()

    if existing_reservation is not None:
        raise HTTPException(
            status_code=409,
            detail=(
                "This apartment has reservation history. "
                "It cannot be deleted."
            ),
        )

    try:
        db.delete(apartment)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Apartment is referenced by a reservation.",
        )


# --------------------------------
# Reservation endpoints
# --------------------------------

@app.get(
    "/api/reservations",
    dependencies=[Depends(require_admin)],
    response_model=list[ReservationResponse],
)
def get_reservations(
    db: Session = Depends(get_db),
):
    reservations = db.scalars(
        select(Reservation).order_by(
            Reservation.check_in.desc(),
            Reservation.id,
        )
    ).all()

    return [
        reservation_response(item)
        for item in reservations
    ]


@app.post(
    "/api/reservations",
    dependencies=[Depends(require_admin)],
    response_model=ReservationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_reservation(
    data: ReservationCreate,
    db: Session = Depends(get_db),
):
    guest_name = data.guestName.strip()

    if not guest_name:
        raise HTTPException(
            status_code=422,
            detail="Guest name cannot be empty.",
        )

    if data.checkOut <= data.checkIn:
        raise HTTPException(
            status_code=422,
            detail="Check-out must be after check-in.",
        )

    # Serialize concurrent bookings for one apartment.
    db.execute(
        text("SELECT pg_advisory_xact_lock(:apartment_id)"),
        {"apartment_id": data.apartmentId},
    )

    apartment = db.get(Apartment, data.apartmentId)

    if apartment is None:
        raise HTTPException(
            status_code=404,
            detail="Apartment not found.",
        )

    conflict = db.scalars(
        select(Reservation).where(
            Reservation.apartment_id == data.apartmentId,
            Reservation.status == "Confirmed",
            Reservation.check_in < data.checkOut,
            Reservation.check_out > data.checkIn,
        ).limit(1)
    ).first()

    if conflict is not None:
        raise HTTPException(
            status_code=409,
            detail=(
                "This apartment is already reserved "
                "for the selected dates."
            ),
        )

    nights = (data.checkOut - data.checkIn).days
    nightly_price = round(apartment.price, 2)
    total_price = round(nights * nightly_price, 2)
    paid = money(data.amountPaid) if data.amountPaid is not None else Decimal("0.00")
    validate_paid(paid, money(total_price))

    reservation = Reservation(
        id=str(uuid4()),
        apartment_id=apartment.id,
        guest_name=guest_name,
        guest_phone=data.guestPhone,
        guest_email=data.guestEmail,
        amount_paid=float(paid),
        check_in=data.checkIn,
        check_out=data.checkOut,
        status="Confirmed",
        nightly_price=nightly_price,
        total_price=total_price,
    )

    db.add(reservation)
    db.flush()  # Ensure the parent reservation exists for the FK.
    sync_legacy_payment(db, reservation, paid)
    db.commit()
    db.refresh(reservation)

    return reservation_response(reservation)


@app.put(
    "/api/reservations/{reservation_id}",
    dependencies=[Depends(require_admin)],
    response_model=ReservationResponse,
)
def update_reservation(
    reservation_id: str,
    data: ReservationCreate,
    db: Session = Depends(get_db),
):
    guest_name = data.guestName.strip()

    if not guest_name:
        raise HTTPException(
            status_code=422,
            detail="Guest name cannot be empty.",
        )

    if data.checkOut <= data.checkIn:
        raise HTTPException(
            status_code=422,
            detail="Check-out must be after check-in.",
        )

    # Lock the target apartment, as in reservation creation, to
    # prevent two concurrent changes from booking the same dates.
    db.execute(
        text("SELECT pg_advisory_xact_lock(:apartment_id)"),
        {"apartment_id": data.apartmentId},
    )

    reservation = db.scalars(
        select(Reservation)
        .where(Reservation.id == reservation_id)
        .with_for_update()
    ).first()

    if reservation is None:
        raise HTTPException(
            status_code=404,
            detail="Reservation not found.",
        )

    if reservation.status != "Confirmed":
        raise HTTPException(
            status_code=409,
            detail="Cancelled reservations cannot be edited.",
        )

    apartment = db.get(Apartment, data.apartmentId)

    if apartment is None:
        raise HTTPException(
            status_code=404,
            detail="Apartment not found.",
        )

    conflict = db.scalars(
        select(Reservation).where(
            Reservation.id != reservation_id,
            Reservation.apartment_id == data.apartmentId,
            Reservation.status == "Confirmed",
            Reservation.check_in < data.checkOut,
            Reservation.check_out > data.checkIn,
        ).limit(1)
    ).first()

    if conflict is not None:
        raise HTTPException(
            status_code=409,
            detail=(
                "This apartment is already reserved "
                "for the selected dates."
            ),
        )

    nights = (data.checkOut - data.checkIn).days
    nightly_price = round(apartment.price, 2)

    new_total = money(nights * nightly_price)
    # Preserve the existing payment when an older frontend omits amountPaid.
    paid = (
        money(data.amountPaid)
        if data.amountPaid is not None
        else money(reservation.amount_paid or 0)
    )
    validate_paid(paid, new_total)
    # A payment ledger must always agree with the cached amount_paid.
    # Once dated payments exist, direct edits of that amount are blocked.
    sync_legacy_payment(db, reservation, paid)

    reservation.apartment_id = apartment.id
    reservation.guest_name = guest_name
    # Older frontends omit these fields; do not erase saved contacts.
    if "guestPhone" in data.model_fields_set:
        reservation.guest_phone = data.guestPhone
    if "guestEmail" in data.model_fields_set:
        reservation.guest_email = data.guestEmail
    reservation.amount_paid = float(paid)
    reservation.check_in = data.checkIn
    reservation.check_out = data.checkOut
    reservation.nightly_price = nightly_price
    reservation.total_price = float(new_total)

    db.commit()
    db.refresh(reservation)
    return reservation_response(reservation)


@app.patch(
    "/api/reservations/{reservation_id}/cancel",
    dependencies=[Depends(require_admin)],
    response_model=ReservationResponse,
)
def cancel_reservation(
    reservation_id: str,
    db: Session = Depends(get_db),
):
    reservation = db.get(Reservation, reservation_id)

    if reservation is None:
        raise HTTPException(
            status_code=404,
            detail="Reservation not found.",
        )

    if reservation.status == "Cancelled":
        return reservation_response(reservation)

    reservation.status = "Cancelled"
    db.commit()
    db.refresh(reservation)

    return reservation_response(reservation)


# --------------------------------
# Business settings endpoints
# --------------------------------

@app.get(
    "/api/settings",
    dependencies=[Depends(require_admin)],
    response_model=BusinessSettingsSchema,
)
def get_settings(
    db: Session = Depends(get_db),
):
    settings = db.get(BusinessSettings, 1)

    if settings is None:
        return BusinessSettingsSchema(
            **DEFAULT_BUSINESS_SETTINGS
        )

    return settings_response(settings)


@app.put(
    "/api/settings",
    dependencies=[Depends(require_admin)],
    response_model=BusinessSettingsSchema,
)
def save_settings(
    data: BusinessSettingsSchema,
    db: Session = Depends(get_db),
):
    # Lock the singleton settings row/key.
    db.execute(
        text("SELECT pg_advisory_xact_lock(987654321)"),
    )

    settings = db.get(BusinessSettings, 1)

    if settings is None:
        settings = BusinessSettings(id=1)
        db.add(settings)

    settings.business_name = data.businessName
    settings.location = data.location
    settings.email = data.email
    settings.phone = data.phone
    settings.check_in_time = data.checkInTime
    settings.check_out_time = data.checkOutTime
    settings.description = data.description

    db.commit()
    db.refresh(settings)

    return settings_response(settings)

