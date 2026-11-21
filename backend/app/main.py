
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import Base, engine, get_db
from .models import Apartment


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="ApartOS + StayLocal API",
    description="Apartment management and booking platform",
    version="1.1.0",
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


class ApartmentCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    location: str = Field(min_length=1, max_length=200)
    price: float = Field(gt=0)
    capacity: int = Field(gt=0)


class ApartmentResponse(ApartmentCreate):
    id: int

    model_config = ConfigDict(from_attributes=True)


@app.get("/")
def root():
    return {
        "message": "Welcome to ApartOS API",
        "version": "1.1.0",
        "status": "running",
    }


@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "service": "ApartOS Backend",
    }


@app.get(
    "/api/apartments",
    response_model=list[ApartmentResponse],
)
def get_apartments(db: Session = Depends(get_db)):
    return db.scalars(
        select(Apartment).order_by(Apartment.id)
    ).all()


@app.post(
    "/api/apartments",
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

    db.delete(apartment)
    db.commit()


@app.get("/api/reservations")
def get_reservations():
    return []

