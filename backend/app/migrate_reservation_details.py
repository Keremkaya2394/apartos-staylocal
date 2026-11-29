
from sqlalchemy import inspect, text

from .database import engine
from .models import Reservation


def main():
    table = Reservation.__table__

    if table.schema is not None:
        raise RuntimeError(
            "This migration expects the default PostgreSQL schema."
        )

    table_name = table.name

    with engine.begin() as connection:
        inspector = inspect(connection)

        if not inspector.has_table(table_name):
            raise RuntimeError(
                f"Table '{table_name}' was not found."
            )

        quoted_table = connection.dialect.identifier_preparer.quote(
            table_name
        )

        columns = {
            column["name"]
            for column in inspector.get_columns(table_name)
        }

        migrations = {
            "guest_phone": (
                "VARCHAR(30)"
            ),
            "guest_email": (
                "VARCHAR(254)"
            ),
            "amount_paid": (
                "NUMERIC(12, 2) NOT NULL DEFAULT 0"
            ),
        }

        for column_name, definition in migrations.items():
            if column_name in columns:
                print(f"Already exists: {column_name}")
                continue

            quoted_column = (
                connection.dialect.identifier_preparer.quote(
                    column_name
                )
            )

            connection.execute(
                text(
                    f"ALTER TABLE {quoted_table} "
                    f"ADD COLUMN {quoted_column} {definition}"
                )
            )

            print(f"Added: {column_name}")

    print("Migration completed successfully.")


if __name__ == "__main__":
    main()
