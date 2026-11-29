"""ApartOS reservation payment ledger.

Requires migrate_payment_history.py to have run first.
"""
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text, select
from sqlalchemy.orm import Session

from .auth import require_admin
from .database import get_db
from .models import Reservation

router = APIRouter(
    prefix="/api/reservations",
    tags=["Payment History"],
    dependencies=[Depends(require_admin)],
)


def money(value: Decimal | float | int) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


class PaymentCreate(BaseModel):
    amount: Decimal = Field(gt=0, decimal_places=2, max_digits=12)
    paidAt: date
    method: Literal["Cash", "Bank Transfer", "Credit Card", "Other"] = "Other"
    note: str | None = Field(default=None, max_length=2000)


class PaymentRead(BaseModel):
    id: str
    reservationId: str
    amount: float
    paidAt: date | None
    method: str
    note: str | None
    isLegacy: bool


class PaymentCreated(BaseModel):
    payment: PaymentRead
    amountPaid: float
    remainingBalance: float
    paymentStatus: Literal["Unpaid", "Partial", "Paid"]


def _payment_read(row) -> PaymentRead:
    return PaymentRead(
        id=row.id,
        reservationId=row.reservation_id,
        amount=float(row.amount),
        paidAt=row.paid_at,
        method=row.method,
        note=row.note,
        isLegacy=row.is_legacy,
    )


def sync_legacy_payment(db: Session, reservation: Reservation, new_amount: Decimal) -> None:
    """Keep old edit/create screens consistent with the new ledger.

    Once an actual dated payment has been recorded, direct changes to the paid
    amount are prohibited; subsequent payments must use POST /payments.
    """
    existing = db.execute(text("""
        SELECT amount, is_legacy FROM reservation_payments
        WHERE reservation_id = :rid
    """), {"rid": reservation.id}).all()
    nonlegacy = [row for row in existing if not row.is_legacy]
    actual_sum = sum((money(row.amount) for row in existing), Decimal("0.00"))

    if nonlegacy:
        if new_amount != actual_sum:
            raise HTTPException(
                status_code=409,
                detail="Payments already have a history. Add further payments through the payment history endpoint instead of editing Amount Paid.",
            )
        return

    if new_amount == Decimal("0.00"):
        db.execute(text("""
            DELETE FROM reservation_payments
            WHERE reservation_id = :rid AND is_legacy = TRUE
        """), {"rid": reservation.id})
    else:
        db.execute(text("""
            INSERT INTO reservation_payments
                (id, reservation_id, amount, paid_at, method, note, is_legacy)
            VALUES (:id, :rid, :amount, NULL, 'Legacy',
                    'Opening balance from earlier payment tracking', TRUE)
            ON CONFLICT (reservation_id) WHERE is_legacy = TRUE
            DO UPDATE SET amount = EXCLUDED.amount
        """), {
            "id": str(uuid4()),
            "rid": reservation.id,
            "amount": new_amount,
        })


@router.get("/{reservation_id}/payments", response_model=list[PaymentRead])
def list_payments(reservation_id: str, db: Session = Depends(get_db)):
    if db.get(Reservation, reservation_id) is None:
        raise HTTPException(status_code=404, detail="Reservation not found.")
    rows = db.execute(text("""
        SELECT id, reservation_id, amount, paid_at, method, note, is_legacy
        FROM reservation_payments
        WHERE reservation_id = :rid
        ORDER BY created_at, id
    """), {"rid": reservation_id}).mappings().all()
    return [_payment_read(row) for row in rows]


@router.post(
    "/{reservation_id}/payments",
    response_model=PaymentCreated,
    status_code=status.HTTP_201_CREATED,
)
def add_payment(reservation_id: str, data: PaymentCreate, db: Session = Depends(get_db)):
    reservation = db.scalars(
        select(Reservation)
        .where(Reservation.id == reservation_id)
        .with_for_update()
    ).first()
    if reservation is None:
        raise HTTPException(status_code=404, detail="Reservation not found.")
    if reservation.status != "Confirmed":
        raise HTTPException(status_code=409, detail="Cannot add payments to cancelled reservations.")

    # Row lock prevents concurrent payments from exceeding the total.
    current = money(reservation.amount_paid or 0)
    total = money(reservation.total_price)
    amount = money(data.amount)
    if current + amount > total:
        raise HTTPException(
            status_code=422,
            detail=f"Payment exceeds remaining balance ({float(total-current):.2f} TRY).",
        )

    payment_id = str(uuid4())
    db.execute(text("""
        INSERT INTO reservation_payments
            (id, reservation_id, amount, paid_at, method, note, is_legacy)
        VALUES (:id, :rid, :amount, :paid_at, :method, :note, FALSE)
    """), {
        "id": payment_id,
        "rid": reservation_id,
        "amount": amount,
        "paid_at": data.paidAt,
        "method": data.method,
        "note": data.note.strip() or None if data.note is not None else None,
    })

    reservation.amount_paid = float(current + amount)
    db.commit()
    remaining = total - current - amount
    return PaymentCreated(
        payment=PaymentRead(
            id=payment_id,
            reservationId=reservation_id,
            amount=float(amount),
            paidAt=data.paidAt,
            method=data.method,
            note=data.note.strip() or None if data.note is not None else None,
            isLegacy=False,
        ),
        amountPaid=float(current + amount),
        remainingBalance=float(remaining),
        paymentStatus="Paid" if remaining == 0 else "Partial",
    )
