"""JWT-protected apartment details editor for ApartOS.
Requires migrate_apartment_details.py to have run first.
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from .auth import require_admin
from .database import get_db
from .models import Apartment

router = APIRouter(
    prefix="/api/admin/apartments",
    tags=["Apartment Details Admin"],
    dependencies=[Depends(require_admin)],
)

AMENITIES = {"Wi-Fi", "Klima", "Otopark", "Mutfak", "Çamaşır Makinesi", "TV", "Balkon", "Deniz Manzarası", "Havuz"}


class ApartmentDetails(BaseModel):
    apartmentId: int
    description: str
    bedrooms: int
    beds: int
    bathrooms: int
    amenities: list[str]


class ApartmentDetailsUpdate(BaseModel):
    description: str = Field(default="", max_length=5000)
    bedrooms: int = Field(ge=0, le=50)
    beds: int = Field(ge=0, le=100)
    bathrooms: int = Field(ge=0, le=50)
    amenities: list[str] = Field(default_factory=list, max_length=30)

    @field_validator("amenities")
    @classmethod
    def validate_amenities(cls, values: list[str]) -> list[str]:
        if len(set(values)) != len(values) or any(v not in AMENITIES for v in values):
            raise ValueError("Invalid or duplicate amenity")
        return values


def check_apartment(db: Session, apartment_id: int) -> None:
    if db.get(Apartment, apartment_id) is None:
        raise HTTPException(status_code=404, detail="Apartment not found.")


def get_details_row(db: Session, apartment_id: int):
    return db.execute(text("""
        SELECT apartment_id, description, bedrooms, beds, bathrooms, amenities
        FROM apartment_details WHERE apartment_id = :apartment_id
    """), {"apartment_id": apartment_id}).mappings().first()


def as_response(apartment_id: int, row) -> ApartmentDetails:
    if row is None:
        return ApartmentDetails(apartmentId=apartment_id, description="", bedrooms=1,
                                beds=1, bathrooms=1, amenities=[])
    return ApartmentDetails(
        apartmentId=apartment_id, description=row["description"],
        bedrooms=row["bedrooms"], beds=row["beds"],
        bathrooms=row["bathrooms"], amenities=row["amenities"],
    )


@router.get("/{apartment_id}/details", response_model=ApartmentDetails)
def read_details(apartment_id: int, db: Session = Depends(get_db)):
    check_apartment(db, apartment_id)
    return as_response(apartment_id, get_details_row(db, apartment_id))


@router.put("/{apartment_id}/details", response_model=ApartmentDetails)
def save_details(apartment_id: int, data: ApartmentDetailsUpdate,
                 db: Session = Depends(get_db)):
    check_apartment(db, apartment_id)
    # CAST is needed to bind JSONB consistently through raw SQL.
    import json
    db.execute(text("""
        INSERT INTO apartment_details
            (apartment_id, description, bedrooms, beds, bathrooms, amenities)
        VALUES (:id, :description, :bedrooms, :beds, :bathrooms, CAST(:amenities AS JSONB))
        ON CONFLICT (apartment_id) DO UPDATE SET
            description = EXCLUDED.description,
            bedrooms = EXCLUDED.bedrooms,
            beds = EXCLUDED.beds,
            bathrooms = EXCLUDED.bathrooms,
            amenities = EXCLUDED.amenities
    """), {
        "id": apartment_id,
        "description": data.description.strip(),
        "bedrooms": data.bedrooms,
        "beds": data.beds,
        "bathrooms": data.bathrooms,
        "amenities": json.dumps(data.amenities, ensure_ascii=False),
    })
    db.commit()
    return as_response(apartment_id, get_details_row(db, apartment_id))