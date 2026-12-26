from datetime import date, datetime

from sqlalchemy import JSON, CheckConstraint, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from ..comun.base import Instante, ahora, nuevo_id


class Base(DeclarativeBase):
    pass


class Miembro(Base):
    __tablename__ = "members"
    __table_args__ = (
        UniqueConstraint("gym_id", "email"),
        UniqueConstraint("gym_id", "number"),
        UniqueConstraint("gym_id", "nfc_id"),
        CheckConstraint("balance >= 0", name="saldo_no_negativo"),
    )
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32), index=True)
    user_id: Mapped[str | None] = mapped_column(String(32))
    number: Mapped[str] = mapped_column(String(12))
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(25), default="")
    nfc_id: Mapped[str | None] = mapped_column(String(32))
    status: Mapped[str] = mapped_column(String(12), default="activo")
    join_date: Mapped[date]
    birth_date: Mapped[date | None]
    gender: Mapped[str | None] = mapped_column(String(10))
    goals: Mapped[list] = mapped_column(JSON, default=list)
    activities: Mapped[list] = mapped_column(JSON, default=list)
    balance: Mapped[int] = mapped_column(default=0)  # en centavos


class Plan(Base):
    __tablename__ = "membership_plans"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(String(255))
    capacity: Mapped[int]
    duration_months: Mapped[int]
    price: Mapped[int]
    services_offered: Mapped[list] = mapped_column(JSON, default=list)
    active: Mapped[bool] = mapped_column(default=True)


class Promocion(Base):
    __tablename__ = "promotions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(50))
    description: Mapped[str] = mapped_column(String(255))
    start_date: Mapped[date]
    end_date: Mapped[date]
    discount_type: Mapped[str] = mapped_column(String(12))
    discount_value: Mapped[int]  # porcentaje, bolivianos o meses, según el tipo
    applicable_to: Mapped[str] = mapped_column(String(15))
    plan_id: Mapped[str | None] = mapped_column(ForeignKey("membership_plans.id"))
    auto_apply: Mapped[bool]
    promo_code: Mapped[str | None] = mapped_column(String(20))
    status: Mapped[bool]


class Membresia(Base):
    __tablename__ = "user_memberships"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32), index=True)
    member_id: Mapped[str] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"), index=True)
    plan_id: Mapped[str] = mapped_column(ForeignKey("membership_plans.id"))
    start_date: Mapped[date]
    end_date: Mapped[date]  # último día en que sirve
    months: Mapped[int]
    status: Mapped[str] = mapped_column(String(10))  # pending, active, cancelled
    promotion_id: Mapped[str | None] = mapped_column(ForeignKey("promotions.id", ondelete="SET NULL"))
    final_price: Mapped[int]
    auto_renew: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(Instante, default=ahora)


class Pago(Base):
    """Todo el dinero que entra o sale: membresías, productos, eventos, recargas y devoluciones."""

    __tablename__ = "payment_logs"
    __table_args__ = (Index("ix_pagos_gym_fecha", "gym_id", "timestamp"),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32))
    member_id: Mapped[str | None] = mapped_column(ForeignKey("members.id", ondelete="SET NULL"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    category: Mapped[str] = mapped_column(String(12))  # membership, product, event, topup, withdrawal
    concept: Mapped[str] = mapped_column(String(200))
    amount: Mapped[int]
    method: Mapped[str] = mapped_column(String(15))
    status: Mapped[str] = mapped_column(String(10))  # completed, pending, cancelled, refunded
    reference: Mapped[str | None] = mapped_column(String(80), unique=True)  # evita cobrar dos veces lo mismo
    membership_id: Mapped[str | None] = mapped_column(ForeignKey("user_memberships.id", ondelete="SET NULL"))
    registered_by: Mapped[str] = mapped_column(String(100))
    timestamp: Mapped[datetime] = mapped_column(Instante, default=ahora)


class Visita(Base):
    __tablename__ = "visits"
    __table_args__ = (Index("ix_visitas_gym_entrada", "gym_id", "entrada"),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32))
    member_id: Mapped[str | None] = mapped_column(ForeignKey("members.id", ondelete="SET NULL"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    plan: Mapped[str] = mapped_column(String(100))
    entrada: Mapped[datetime] = mapped_column(Instante)
    salida: Mapped[datetime | None] = mapped_column(Instante)
    cerrada: Mapped[bool] = mapped_column(default=False)  # se fue sin pasar la tarjeta


class Acceso(Base):
    """Cada vez que se pasa una tarjeta o se marca a alguien a mano, con su resultado."""

    __tablename__ = "access_logs"
    __table_args__ = (Index("ix_accesos_gym_fecha", "gym_id", "timestamp"),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32))
    member_id: Mapped[str | None] = mapped_column(ForeignKey("members.id", ondelete="SET NULL"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    nfc_id: Mapped[str | None] = mapped_column(String(32))
    timestamp: Mapped[datetime] = mapped_column(Instante, default=ahora)
    status: Mapped[str] = mapped_column(String(8))  # granted, denied
    kind: Mapped[str | None] = mapped_column(String(8))  # entry, exit
    reason: Mapped[str | None] = mapped_column(String(30))
    device_type: Mapped[str] = mapped_column(String(10))  # card, manual


class Alerta(Base):
    __tablename__ = "access_alerts"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32), index=True)
    member_id: Mapped[str | None] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(100))
    type: Mapped[str] = mapped_column(String(30))
    nfc_id: Mapped[str | None] = mapped_column(String(32))
    timestamp: Mapped[datetime] = mapped_column(Instante, default=ahora)
    resolved_by: Mapped[str | None] = mapped_column(String(100))


class CodigoNfc(Base):
    """Código corto que la recepción dicta al lector para vincular una tarjeta."""

    __tablename__ = "nfc_links"
    code: Mapped[str] = mapped_column(String(6), primary_key=True)
    gym_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    member_id: Mapped[str] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(Instante, default=ahora)
