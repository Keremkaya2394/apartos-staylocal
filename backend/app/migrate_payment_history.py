
from uuid import uuid4

from sqlalchemy import text

from .database import engine


def migrate():
    with engine.begin() as connection:
        connection.execute(
            text("""
                CREATE TABLE IF NOT EXISTS reservation_payments (
                    id VARCHAR(36) PRIMARY KEY,

                    reservation_id VARCHAR(36) NOT NULL
                        REFERENCES reservations(id),

                    amount NUMERIC(12, 2) NOT NULL
                        CHECK (amount > 0),

                    paid_at DATE,

                    method VARCHAR(30) NOT NULL
                        DEFAULT 'Other',

                    note TEXT,

                    is_legacy BOOLEAN NOT NULL
                        DEFAULT FALSE,

                    created_at TIMESTAMPTZ NOT NULL
                        DEFAULT NOW()
                )
            """)
        )

        connection.execute(
            text("""
                CREATE INDEX IF NOT EXISTS
                    ix_reservation_payments_reservation_id
                ON reservation_payments (reservation_id)
            """)
        )

        connection.execute(
            text("""
                CREATE UNIQUE INDEX IF NOT EXISTS
                    ux_reservation_payments_legacy
                ON reservation_payments (reservation_id)
                WHERE is_legacy = TRUE
            """)
        )

        # Previously recorded amounts are migrated as
        # opening balances, not dated payment transactions.
        old_payments = connection.execute(
            text("""
                SELECT id, amount_paid
                FROM reservations
                WHERE amount_paid > 0
            """)
        ).all()

        migrated = 0

        for reservation_id, amount in old_payments:
            result = connection.execute(
                text("""
                    INSERT INTO reservation_payments (
                        id,
                        reservation_id,
                        amount,
                        paid_at,
                        method,
                        note,
                        is_legacy
                    )
                    VALUES (
                        :id,
                        :reservation_id,
                        :amount,
                        NULL,
                        'Legacy',
                        'Opening balance from previous payment tracking',
                        TRUE
                    )
                    ON CONFLICT (reservation_id)
                        WHERE is_legacy = TRUE
                    DO NOTHING
                    RETURNING id
                """),
                {
                    "id": str(uuid4()),
                    "reservation_id": reservation_id,
                    "amount": amount,
                },
            ).first()

            if result is not None:
                migrated += 1

        total = connection.execute(
            text("""
                SELECT COUNT(*)
                FROM reservation_payments
            """)
        ).scalar_one()

    print("Payment history table is ready.")
    print(f"Legacy payment records migrated: {migrated}")
    print(f"Total payment records: {total}")
    print("Migration completed successfully.")


if __name__ == "__main__":
    migrate()
