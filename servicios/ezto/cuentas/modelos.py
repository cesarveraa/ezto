from datetime import datetime

from sqlalchemy import JSON, ForeignKey, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from ..comun.base import Instante, ahora, nuevo_id


class Base(DeclarativeBase):
    pass


class Gym(Base):
    __tablename__ = "gyms"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    name: Mapped[str] = mapped_column(String(100))
    address: Mapped[str] = mapped_column(String(200))
    phone: Mapped[str] = mapped_column(String(25))
    opening_hours: Mapped[str] = mapped_column(String(120))
    services_offered: Mapped[list] = mapped_column(JSON, default=list)
    capacity: Mapped[int]
    social_media: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(Instante, default=ahora)


class Personal(Base):
    """Entrenadores y personal del gimnasio. Tengan o no una cuenta para entrar."""

    __tablename__ = "personal"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(ForeignKey("gyms.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(20))
    schedule: Mapped[str] = mapped_column(String(100))
    access_level: Mapped[str] = mapped_column(String(10))


class Usuario(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(ForeignKey("gyms.id"), index=True)
    email: Mapped[str] = mapped_column(String(120), unique=True)
    full_name: Mapped[str] = mapped_column(String(100))
    phone: Mapped[str] = mapped_column(String(25), default="")
    password_hash: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(20))
    member_id: Mapped[str | None] = mapped_column(String(32), unique=True)
    personal_id: Mapped[str | None] = mapped_column(ForeignKey("personal.id", ondelete="CASCADE"), unique=True)
    created_at: Mapped[datetime] = mapped_column(Instante, default=ahora)


class Sesion(Base):
    """Una sesión abierta. Solo se guarda la huella del código que la renueva."""

    __tablename__ = "sessions"
    huella: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime] = mapped_column(Instante)
