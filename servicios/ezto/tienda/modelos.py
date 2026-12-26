from datetime import date, datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, Text, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from ..comun.base import Instante, ahora, nuevo_id


class Base(DeclarativeBase):
    pass


class Proveedor(Base):
    __tablename__ = "suppliers"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(100))
    contact_email: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(25))
    address: Mapped[str] = mapped_column(String(200))
    payment_terms: Mapped[str] = mapped_column(String(100), default="")
    status: Mapped[str] = mapped_column(String(12), default="activo")


class Producto(Base):
    __tablename__ = "products"
    __table_args__ = (UniqueConstraint("gym_id", "sku"), CheckConstraint("current_stock >= 0", name="existencias_no_negativas"))
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(100))
    sku: Mapped[str] = mapped_column(String(15))
    category: Mapped[str] = mapped_column(String(12))
    description: Mapped[str] = mapped_column(String(500), default="")
    purchase_price: Mapped[int]
    sale_price: Mapped[int]
    current_stock: Mapped[int] = mapped_column(default=0)
    min_stock: Mapped[int] = mapped_column(default=5)
    expiration_date: Mapped[date | None]
    supplier_id: Mapped[str] = mapped_column(ForeignKey("suppliers.id"))
    barcode: Mapped[str | None] = mapped_column(String(13))
    status: Mapped[str] = mapped_column(String(14), default="activo")
    image: Mapped[str | None] = mapped_column(Text)  # data URL pequeña


class Movimiento(Base):
    """Todo cambio de existencias deja un movimiento. No se editan: un error se corrige con otro."""

    __tablename__ = "inventory_movements"
    __table_args__ = (Index("ix_movimientos_gym_fecha", "gym_id", "movement_date"),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32))
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    movement_type: Mapped[str] = mapped_column(String(10))  # entrada, salida, ajuste, devolucion
    quantity: Mapped[int]  # con signo: lo que cambió
    stock_after: Mapped[int]
    reason: Mapped[str] = mapped_column(String(200))
    supplier_id: Mapped[str | None] = mapped_column(ForeignKey("suppliers.id"))
    unit_cost: Mapped[int | None]
    sale_id: Mapped[str | None] = mapped_column(String(32))
    responsible: Mapped[str] = mapped_column(String(100))
    movement_date: Mapped[datetime] = mapped_column(Instante, default=ahora)


class Venta(Base):
    __tablename__ = "sales"
    __table_args__ = (Index("ix_ventas_gym_fecha", "gym_id", "sale_date"),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=nuevo_id)
    gym_id: Mapped[str] = mapped_column(String(32))
    client_id: Mapped[str | None] = mapped_column(String(32))
    client_name: Mapped[str] = mapped_column(String(100), default="")
    payment_method: Mapped[str] = mapped_column(String(15))
    notes: Mapped[str] = mapped_column(String(500), default="")
    total_amount: Mapped[int]
    status: Mapped[str] = mapped_column(String(12))  # pendiente, completada, cancelada, devuelta
    seller: Mapped[str] = mapped_column(String(100))
    sale_date: Mapped[datetime] = mapped_column(Instante, default=ahora)
    items: Mapped[list["Detalle"]] = relationship(cascade="all, delete-orphan", order_by="Detalle.id")


class Detalle(Base):
    __tablename__ = "sale_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    sale_id: Mapped[str] = mapped_column(ForeignKey("sales.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[str] = mapped_column(String(32))
    name: Mapped[str] = mapped_column(String(100))  # como se llamaba al venderlo
    quantity: Mapped[int]
    unit_price: Mapped[int]
