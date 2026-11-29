
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from getpass import getpass
from pathlib import Path

import jwt
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import (
    HTTPAuthorizationCredentials,
    HTTPBearer,
)
from jwt.exceptions import InvalidTokenError
from pwdlib import PasswordHash
from pydantic import BaseModel, Field
from sqlalchemy import Integer, String, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from .database import Base, engine, get_db


# Load environment variables
load_dotenv(
    Path(__file__).resolve().parents[1] / ".env"
)

JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "")
JWT_ALGORITHM = "HS256"
TOKEN_EXPIRE_MINUTES = 30

password_hash = PasswordHash.recommended()
bearer_scheme = HTTPBearer()

router = APIRouter(
    prefix="/api/auth",
    tags=["Authentication"],
)


# ---------------------------------
# User database model
# ---------------------------------

class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    username: Mapped[str] = mapped_column(
        String(50),
        unique=True,
        nullable=False,
        index=True,
    )

    hashed_password: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    role: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="admin",
    )


# ---------------------------------
# Request and response schemas
# ---------------------------------

class LoginRequest(BaseModel):
    username: str = Field(min_length=1)
    password: str = Field(min_length=1)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserResponse(BaseModel):
    id: int
    username: str
    role: str


# ---------------------------------
# JWT and password functions
# ---------------------------------

def get_jwt_secret() -> str:
    if len(JWT_SECRET_KEY) < 32:
        raise RuntimeError(
            "JWT_SECRET_KEY must be configured "
            "in backend/.env with at least 32 characters."
        )

    return JWT_SECRET_KEY


def make_token(user: User) -> str:
    expires = datetime.now(timezone.utc) + timedelta(
        minutes=TOKEN_EXPIRE_MINUTES
    )

    payload = {
        "sub": str(user.id),
        "role": user.role,
        "exp": expires,
    }

    return jwt.encode(
        payload,
        get_jwt_secret(),
        algorithm=JWT_ALGORITHM,
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(
        bearer_scheme
    ),
    db: Session = Depends(get_db),
) -> User:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired login token.",
        headers={
            "WWW-Authenticate": "Bearer"
        },
    )

    try:
        payload = jwt.decode(
            credentials.credentials,
            get_jwt_secret(),
            algorithms=[JWT_ALGORITHM],
        )

        user_id = int(payload["sub"])

    except (
        InvalidTokenError,
        KeyError,
        TypeError,
        ValueError,
    ):
        raise unauthorized

    user = db.get(User, user_id)

    if user is None:
        raise unauthorized

    return user


def require_admin(
    user: User = Depends(get_current_user),
) -> User:
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required.",
        )

    return user


# ---------------------------------
# Authentication endpoints
# ---------------------------------

@router.post(
    "/login",
    response_model=TokenResponse,
)
def login(
    data: LoginRequest,
    db: Session = Depends(get_db),
):
    username = data.username.strip().lower()

    user = db.scalar(
        select(User).where(
            User.username == username
        )
    )

    if user is None:
        # Check a dummy hash even if the user is missing.
        password_hash.verify(
            data.password,
            password_hash.hash("invalid-password"),
        )
        valid = False
    else:
        valid = password_hash.verify(
            data.password,
            user.hashed_password,
        )

    if not valid or user is None:
        raise HTTPException(
            status_code=401,
            detail="Incorrect username or password.",
        )

    return TokenResponse(
        access_token=make_token(user),
    )


@router.get(
    "/me",
    response_model=UserResponse,
)
def current_user(
    user: User = Depends(get_current_user),
):
    return UserResponse(
        id=user.id,
        username=user.username,
        role=user.role,
    )


# ---------------------------------
# Create first admin from terminal
# ---------------------------------

def create_admin() -> None:
    get_jwt_secret()

    Base.metadata.create_all(bind=engine)

    print("ApartOS - Create administrator")

    username = input(
        "New username: "
    ).strip().lower()

    if not re.fullmatch(
        r"[a-z0-9_]{3,50}",
        username,
    ):
        print(
            "Username must be 3-50 characters "
            "using letters, numbers or underscores."
        )
        return

    with Session(engine) as db:
        existing = db.scalar(
            select(User).where(
                User.username == username
            )
        )

        if existing is not None:
            print("This username already exists.")
            return

        password = getpass("New password: ")
        repeated_password = getpass("Repeat password: ")

        if password != repeated_password:
            print("Passwords do not match.")
            return

        if len(password) < 12:
            print(
                "Password must contain at least "
                "12 characters."
            )
            return

        user = User(
            username=username,
            hashed_password=password_hash.hash(
                password
            ),
            role="admin",
        )

        db.add(user)
        db.commit()

        print(
            "Administrator created successfully."
        )


if __name__ == "__main__":
    if (
        len(sys.argv) == 2
        and sys.argv[1] == "create-admin"
    ):
        create_admin()
    else:
        print(
            "Usage: python -m app.auth create-admin"
        )
