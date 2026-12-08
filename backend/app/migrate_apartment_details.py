
"""Create apartment details and photo metadata tables."""

from sqlalchemy import text
from .database import engine


def migrate():
    with engine.begin() as connection:
        connection.execute(
            text("""
                CREATE TABLE IF NOT EXISTS apartment_details (
                    apartment_id INTEGER PRIMARY KEY
                        REFERENCES apartments(id) ON DELETE CASCADE,

                    description TEXT NOT NULL DEFAULT '',

                    bedrooms INTEGER NOT NULL DEFAULT 1
                        CHECK (bedrooms >= 0),

                    beds INTEGER NOT NULL DEFAULT 1
                        CHECK (beds >= 0),

                    bathrooms INTEGER NOT NULL DEFAULT 1
                        CHECK (bathrooms >= 0),

                    amenities JSONB NOT NULL DEFAULT '[]'::jsonb
                        CHECK (jsonb_typeof(amenities) = 'array')
                )
            """)
        )

        connection.execute(
            text("""
                CREATE TABLE IF NOT EXISTS apartment_photos (
                    id VARCHAR(36) PRIMARY KEY,

                    apartment_id INTEGER NOT NULL
                        REFERENCES apartments(id) ON DELETE CASCADE,

                    storage_key VARCHAR(300) NOT NULL UNIQUE,

                    alt_text VARCHAR(200) NOT NULL DEFAULT '',

                    position INTEGER NOT NULL DEFAULT 0,

                    created_at TIMESTAMPTZ NOT NULL
                        DEFAULT NOW()
                )
            """)
        )

        connection.execute(
            text("""
                CREATE INDEX IF NOT EXISTS
                    ix_apartment_photos_apartment_id
                ON apartment_photos (apartment_id)
            """)
        )

        # Give existing apartments a default details row.
        connection.execute(
            text("""
                INSERT INTO apartment_details (apartment_id)
                SELECT id FROM apartments
                ON CONFLICT (apartment_id) DO NOTHING
            """)
        )

        details_count = connection.execute(
            text("SELECT COUNT(*) FROM apartment_details")
        ).scalar_one()

        photos_count = connection.execute(
            text("SELECT COUNT(*) FROM apartment_photos")
        ).scalar_one()

    print("Apartment details table is ready.")
    print("Apartment photos table is ready.")
    print(f"Apartment detail records: {details_count}")
    print(f"Photo records: {photos_count}")
    print("Migration completed successfully.")


if __name__ == "__main__":
    migrate()
