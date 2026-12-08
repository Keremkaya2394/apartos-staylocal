
"""Create the StayLocal booking requests table."""

from sqlalchemy import text
from .database import engine


def migrate():
    with engine.begin() as connection:
        connection.execute(
            text("""
                CREATE TABLE IF NOT EXISTS booking_requests (
                    id VARCHAR(36) PRIMARY KEY,

                    apartment_id INTEGER NOT NULL
                        REFERENCES apartments(id),

                    guest_name VARCHAR(150) NOT NULL,
                    guest_phone VARCHAR(30) NOT NULL,
                    guest_email VARCHAR(254) NOT NULL,

                    check_in DATE NOT NULL,
                    check_out DATE NOT NULL,

                    guest_count INTEGER NOT NULL,

                    nightly_price NUMERIC(12, 2) NOT NULL,
                    total_price NUMERIC(12, 2) NOT NULL,

                    status VARCHAR(20) NOT NULL
                        DEFAULT 'Pending',

                    created_at TIMESTAMPTZ NOT NULL
                        DEFAULT NOW(),

                    reviewed_at TIMESTAMPTZ,

                    reservation_id VARCHAR(36)
                        REFERENCES reservations(id),

                    CONSTRAINT ck_booking_request_dates
                        CHECK (check_out > check_in),

                    CONSTRAINT ck_booking_request_guests
                        CHECK (guest_count > 0),

                    CONSTRAINT ck_booking_request_status
                        CHECK (
                            status IN (
                                'Pending',
                                'Approved',
                                'Rejected'
                            )
                        )
                )
            """)
        )

        connection.execute(
            text("""
                CREATE INDEX IF NOT EXISTS
                    ix_booking_requests_status
                ON booking_requests (status)
            """)
        )

        connection.execute(
            text("""
                CREATE INDEX IF NOT EXISTS
                    ix_booking_requests_apartment
                ON booking_requests (apartment_id)
            """)
        )

        count = connection.execute(
            text("""
                SELECT COUNT(*)
                FROM booking_requests
            """)
        ).scalar_one()

    print("Booking requests table is ready.")
    print(f"Existing booking requests: {count}")
    print("Migration completed successfully.")


if __name__ == "__main__":
    migrate()
