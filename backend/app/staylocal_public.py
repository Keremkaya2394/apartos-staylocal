
"""StayLocal public catalogue, availability and apartment photos."""

from datetime import date
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
)
from fastapi.responses import FileResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from .auth import require_admin
from .database import get_db
from .models import Apartment, Reservation


router = APIRouter(
    prefix="/api/public",
    tags=["StayLocal Public"],
)

MEDIA_DIR = (
    Path(__file__).resolve().parent.parent
    / "media"
    / "apartments"
)

MAX_UPLOAD_BYTES = 8 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000

ALLOWED_IMAGE_FORMATS = {
    "JPEG",
    "PNG",
    "WEBP",
}


class PublicApartment(BaseModel):
    id: int
    name: str
    location: str
    price: float
    capacity: int

    description: str = ""
    bedrooms: int = 1
    beds: int = 1
    bathrooms: int = 1
    amenities: list[str] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class AvailabilityResponse(BaseModel):
    apartmentId: int
    checkIn: date
    checkOut: date
    nights: int
    available: bool
    nightlyPrice: float
    totalPrice: float


class PublicPhoto(BaseModel):
    id: str
    apartmentId: int
    altText: str
    position: int
    url: str


def get_apartment_or_404(
    db: Session,
    apartment_id: int,
) -> Apartment:
    apartment = db.get(Apartment, apartment_id)

    if apartment is None:
        raise HTTPException(
            status_code=404,
            detail="Apartment not found.",
        )

    return apartment


def get_details(
    db: Session,
    apartment_id: int,
) -> dict:
    row = db.execute(
        text("""
            SELECT
                description,
                bedrooms,
                beds,
                bathrooms,
                amenities
            FROM apartment_details
            WHERE apartment_id = :apartment_id
        """),
        {"apartment_id": apartment_id},
    ).mappings().first()

    if row is None:
        return {
            "description": "",
            "bedrooms": 1,
            "beds": 1,
            "bathrooms": 1,
            "amenities": [],
        }

    return {
        "description": row["description"],
        "bedrooms": row["bedrooms"],
        "beds": row["beds"],
        "bathrooms": row["bathrooms"],
        "amenities": row["amenities"],
    }


def apartment_response(
    apartment: Apartment,
    db: Session,
) -> PublicApartment:
    return PublicApartment(
        id=apartment.id,
        name=apartment.name,
        location=apartment.location,
        price=apartment.price,
        capacity=apartment.capacity,
        **get_details(db, apartment.id),
    )


def photo_response(row) -> PublicPhoto:
    return PublicPhoto(
        id=row["id"],
        apartmentId=row["apartment_id"],
        altText=row["alt_text"],
        position=row["position"],
        url=f"/api/public/photos/{row['id']}/file",
    )


@router.get(
    "/apartments",
    response_model=list[PublicApartment],
)
def list_public_apartments(
    db: Session = Depends(get_db),
):
    apartments = db.scalars(
        select(Apartment).order_by(Apartment.id)
    ).all()

    return [
        apartment_response(apartment, db)
        for apartment in apartments
    ]


@router.get(
    "/apartments/{apartment_id}",
    response_model=PublicApartment,
)
def get_public_apartment(
    apartment_id: int,
    db: Session = Depends(get_db),
):
    apartment = get_apartment_or_404(db, apartment_id)

    return apartment_response(apartment, db)


@router.get(
    "/apartments/{apartment_id}/availability",
    response_model=AvailabilityResponse,
)
def check_apartment_availability(
    apartment_id: int,
    check_in: date = Query(alias="checkIn"),
    check_out: date = Query(alias="checkOut"),
    db: Session = Depends(get_db),
):
    apartment = get_apartment_or_404(db, apartment_id)

    if check_in < date.today():
        raise HTTPException(
            status_code=422,
            detail="Check-in cannot be in the past.",
        )

    if check_out <= check_in:
        raise HTTPException(
            status_code=422,
            detail="Check-out must be after check-in.",
        )

    existing_booking = db.scalars(
        select(Reservation)
        .where(
            Reservation.apartment_id == apartment_id,
            Reservation.status == "Confirmed",
            Reservation.check_in < check_out,
            Reservation.check_out > check_in,
        )
        .limit(1)
    ).first()

    nights = (check_out - check_in).days
    nightly_price = round(apartment.price, 2)

    return AvailabilityResponse(
        apartmentId=apartment.id,
        checkIn=check_in,
        checkOut=check_out,
        nights=nights,
        available=existing_booking is None,
        nightlyPrice=nightly_price,
        totalPrice=round(nights * nightly_price, 2),
    )


# --------------------------------
# Public photo endpoints
# --------------------------------

@router.get(
    "/apartments/{apartment_id}/photos",
    response_model=list[PublicPhoto],
)
def list_apartment_photos(
    apartment_id: int,
    db: Session = Depends(get_db),
):
    get_apartment_or_404(db, apartment_id)

    rows = db.execute(
        text("""
            SELECT
                id,
                apartment_id,
                alt_text,
                position
            FROM apartment_photos
            WHERE apartment_id = :apartment_id
            ORDER BY position, created_at, id
        """),
        {"apartment_id": apartment_id},
    ).mappings().all()

    return [photo_response(row) for row in rows]


@router.get("/photos/{photo_id}/file")
def serve_apartment_photo(
    photo_id: str,
    db: Session = Depends(get_db),
):
    row = db.execute(
        text("""
            SELECT storage_key
            FROM apartment_photos
            WHERE id = :photo_id
        """),
        {"photo_id": photo_id},
    ).mappings().first()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Photo not found.",
        )

    storage_key = row["storage_key"]

    # Only server-generated WebP filenames may be served.
    if (
        not isinstance(storage_key, str)
        or len(storage_key) != 37
        or not storage_key.endswith(".webp")
        or not all(
            char in "0123456789abcdef"
            for char in storage_key[:32]
        )
    ):
        raise HTTPException(
            status_code=404,
            detail="Photo file not found.",
        )

    file_path = MEDIA_DIR / storage_key

    if not file_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Photo file not found.",
        )

    return FileResponse(
        path=file_path,
        media_type="image/webp",
    )


# --------------------------------
# Admin-only photo endpoints
# --------------------------------

@router.post(
    "/apartments/{apartment_id}/photos",
    response_model=PublicPhoto,
    status_code=201,
    dependencies=[Depends(require_admin)],
)
async def upload_apartment_photo(
    apartment_id: int,
    file: UploadFile = File(...),
    alt_text: str = Form(default="", alias="altText"),
    db: Session = Depends(get_db),
):
    get_apartment_or_404(db, apartment_id)

    if len(alt_text) > 200:
        raise HTTPException(
            status_code=422,
            detail="Photo description is too long.",
        )

    content = await file.read(MAX_UPLOAD_BYTES + 1)
    await file.close()

    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Image must be smaller than 8 MB.",
        )

    try:
        with Image.open(BytesIO(content)) as image:
            if image.format not in ALLOWED_IMAGE_FORMATS:
                raise HTTPException(
                    status_code=415,
                    detail="Only JPEG, PNG or WebP is supported.",
                )

            if image.width * image.height > MAX_IMAGE_PIXELS:
                raise HTTPException(
                    status_code=413,
                    detail="Image resolution is too large.",
                )

            image.load()

            cleaned = ImageOps.exif_transpose(image)
            cleaned = cleaned.convert("RGB")

            output = BytesIO()
            cleaned.save(
                output,
                format="WEBP",
                quality=85,
                method=4,
            )

    except HTTPException:
        raise
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        Image.DecompressionBombError,
    ):
        raise HTTPException(
            status_code=415,
            detail="Invalid or unsupported image.",
        )

    photo_id = str(uuid4())
    storage_key = f"{uuid4().hex}.webp"

    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    file_path = MEDIA_DIR / storage_key

    # Exclusive creation prevents accidental overwrites.
    with file_path.open("xb") as saved_file:
        saved_file.write(output.getvalue())

    try:
        position = db.execute(
            text("""
                SELECT COALESCE(MAX(position), -1) + 1
                FROM apartment_photos
                WHERE apartment_id = :apartment_id
            """),
            {"apartment_id": apartment_id},
        ).scalar_one()

        db.execute(
            text("""
                INSERT INTO apartment_photos (
                    id,
                    apartment_id,
                    storage_key,
                    alt_text,
                    position
                )
                VALUES (
                    :id,
                    :apartment_id,
                    :storage_key,
                    :alt_text,
                    :position
                )
            """),
            {
                "id": photo_id,
                "apartment_id": apartment_id,
                "storage_key": storage_key,
                "alt_text": alt_text.strip(),
                "position": position,
            },
        )

        db.commit()

    except Exception:
        db.rollback()
        file_path.unlink(missing_ok=True)
        raise

    return PublicPhoto(
        id=photo_id,
        apartmentId=apartment_id,
        altText=alt_text.strip(),
        position=position,
        url=f"/api/public/photos/{photo_id}/file",
    )


@router.delete(
    "/apartments/{apartment_id}/photos/{photo_id}",
    status_code=204,
    dependencies=[Depends(require_admin)],
)
def delete_apartment_photo(
    apartment_id: int,
    photo_id: str,
    db: Session = Depends(get_db),
):
    get_apartment_or_404(db, apartment_id)

    row = db.execute(
        text("""
            SELECT storage_key
            FROM apartment_photos
            WHERE id = :photo_id
              AND apartment_id = :apartment_id
        """),
        {
            "photo_id": photo_id,
            "apartment_id": apartment_id,
        },
    ).mappings().first()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Photo not found.",
        )

    db.execute(
        text("""
            DELETE FROM apartment_photos
            WHERE id = :photo_id
              AND apartment_id = :apartment_id
        """),
        {
            "photo_id": photo_id,
            "apartment_id": apartment_id,
        },
    )

    db.commit()

    storage_key = row["storage_key"]

    if (
        len(storage_key) == 37
        and storage_key.endswith(".webp")
        and all(
            c in "0123456789abcdef"
            for c in storage_key[:32]
        )
    ):
        (MEDIA_DIR / storage_key).unlink(missing_ok=True)
