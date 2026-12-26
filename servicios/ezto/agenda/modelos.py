from datetime import date, datetime

from sqlalchemy import JSON, ForeignKey, Index, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from ..comun.base import Instante, ahora, nuevo_id


class Base(DeclarativeBase):
    pass


class Clase(Base):
    __tablename__ = "classes"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(String(500))
    instructor: Mapped[str] = mapped_column(String(50))
    capacity: Mapped[int]
    location: Mapped[str] = mapped_column(String(50), default="")
    status: Mapped[bool] = mapped_column(default=True)
    sessions: Mapped[list] = mapped_column(JSON)  # [{day, start_time, end_time}], se repite cada semana


class Evento(Base):
    __tablename__ = "events"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(String(500))
    organizer: Mapped[str] = mapped_column(String(50))
    start_time: Mapped[datetime] = mapped_column(Instante)
    end_time: Mapped[datetime] = mapped_column(Instante)
    capacity: Mapped[int]
    location: Mapped[str] = mapped_column(String(50), default="")
    event_type: Mapped[str] = mapped_column(String(30), default="")
    price: Mapped[int] = mapped_column(default=0)
    status: Mapped[bool] = mapped_column(default=True)


class Reserva(Base):
    """Un lugar en una clase (en una fecha concreta) o en un evento."""

    __tablename__ = "reservations"
    __table_args__ = (Index("ix_reservas_clase", "class_id", "reservation_date", "start_time"),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32), index=True)
    member_id: Mapped[str] = mapped_column(String(32), index=True)
    member_name: Mapped[str] = mapped_column(String(100))
    class_id: Mapped[str | None] = mapped_column(ForeignKey("classes.id", ondelete="CASCADE"))
    event_id: Mapped[str | None] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    reservation_date: Mapped[date]
    start_time: Mapped[str] = mapped_column(String(5))
    status: Mapped[str] = mapped_column(String(10), default="active")  # paying, active, completed, cancelled
    paid: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(Instante, default=ahora)
