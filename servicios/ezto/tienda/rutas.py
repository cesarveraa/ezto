import base64
from datetime import date, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response
from pydantic import AfterValidator, Field, StringConstraints, model_validator
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ..comun.base import ahora, dependencia, nuevo_id
from ..comun.datos import Correo, Entrada, Monto, Nombre, Tarjeta, Telefono, a_bs, a_centavos
from ..comun.errores import Falla, no_encontrado
from ..comun.interno import SinRespuesta, llamar
from ..comun.seguridad import COMPLETO, ESTANDAR, LIMITADO, Quien, personal
from .modelos import Detalle, Movimiento, Producto, Proveedor, Venta

router = APIRouter()
db = dependencia("tienda")

TIPOS_IMAGEN = {"data:image/webp;base64": b"RIFF", "data:image/jpeg;base64": b"\xff\xd8", "data:image/png;base64": b"\x89PNG"}


# ---------- Proveedores ----------

class DatosProveedor(Entrada):
    name: Nombre
    contact_email: Correo
    phone: Telefono
    address: Annotated[str, StringConstraints(min_length=3, max_length=200)]
    payment_terms: Annotated[str, StringConstraints(max_length=100)] = ""
    status: Literal["activo", "inactivo", "suspendido"] = "activo"


def _proveedor(p: Proveedor, productos: list[str]) -> dict:
    return {k: getattr(p, k) for k in ("id", "name", "contact_email", "phone", "address", "payment_terms", "status")} | {
        "products": productos}


def _buscar(s: Session, modelo, gym_id: str, id: str, que: str):
    x = s.get(modelo, id)
    if not x or x.gym_id != gym_id:
        raise no_encontrado(que)
    return x


def _productos_de(s: Session, proveedor_id: str) -> list[str]:
    return list(s.scalars(select(Producto.name).where(Producto.supplier_id == proveedor_id).order_by(Producto.name)))


@router.get("/suppliers", tags=["Proveedores"])
def listar_proveedores(q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    return [_proveedor(p, _productos_de(s, p.id)) for p in
            s.scalars(select(Proveedor).where(Proveedor.gym_id == q.gym_id).order_by(Proveedor.name))]


@router.post("/suppliers/create", tags=["Proveedores"], status_code=201)
def crear_proveedor(d: DatosProveedor, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = Proveedor(gym_id=q.gym_id, **d.model_dump())
    s.add(p)
    s.commit()
    return _proveedor(p, [])


@router.patch("/suppliers/update/{id}", tags=["Proveedores"])
def cambiar_proveedor(id: str, d: DatosProveedor, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = _buscar(s, Proveedor, q.gym_id, id, "ese proveedor")
    for campo, valor in d.model_dump().items():
        setattr(p, campo, valor)
    s.commit()
    return _proveedor(p, _productos_de(s, id))


@router.delete("/suppliers/delete/{id}", tags=["Proveedores"], status_code=204)
def quitar_proveedor(id: str, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = _buscar(s, Proveedor, q.gym_id, id, "ese proveedor")
    if _productos_de(s, id) or s.scalar(select(Movimiento.id).where(Movimiento.supplier_id == id).limit(1)):
        raise Falla(409, "supplier_in_use", "Tiene productos o compras registradas. Puedes marcarlo como inactivo.")
    s.delete(p)
    s.commit()
    return Response(status_code=204)


# ---------- Productos ----------

def _imagen(v: str | None) -> str | None:
    if not v:
        return None
    cabecera, _, datos = v.partition(",")
    try:
        contenido = base64.b64decode(datos, validate=True)
    except ValueError:
        raise ValueError("La imagen no se pudo leer")
    if cabecera not in TIPOS_IMAGEN or not contenido.startswith(TIPOS_IMAGEN[cabecera]):
        raise ValueError("Usa una imagen JPG, PNG o WebP")
    if len(contenido) > 200_000:
        raise ValueError("La imagen es muy grande")
    return v


class DatosProducto(Entrada):
    name: Nombre
    sku: Annotated[str, StringConstraints(to_upper=True, pattern=r"^[A-Za-z0-9\-]{4,15}$")]
    category: Literal["suplementos", "ropa", "equipo", "accesorios", "bebidas", "otros"]
    description: Annotated[str, StringConstraints(max_length=500)] = ""
    purchase_price: Monto
    sale_price: Monto
    min_stock: int = Field(5, ge=0, le=100_000)
    expiration_date: date | None = None
    supplier_id: str
    barcode: Annotated[str, StringConstraints(pattern=r"^\d{12,13}$")] | None = None
    status: Literal["activo", "descontinuado"] = "activo"
    image: Annotated[str | None, AfterValidator(_imagen)] = None

    @model_validator(mode="after")
    def ganancia(self):
        if self.sale_price <= self.purchase_price:
            raise ValueError("El precio de venta debe ser mayor al de compra")
        return self


class ProductoNuevo(DatosProducto):
    current_stock: int = Field(0, ge=0, le=100_000)


def _producto(p: Producto) -> dict:
    return {k: getattr(p, k) for k in ("id", "name", "sku", "category", "description", "current_stock", "min_stock",
                                       "expiration_date", "supplier_id", "barcode", "status", "image")} | {
        "purchase_price": a_bs(p.purchase_price), "sale_price": a_bs(p.sale_price),
        "profit_margin": round((p.sale_price - p.purchase_price) / p.purchase_price * 100, 1),
        "low_stock": p.current_stock <= p.min_stock}


def _para_guardar(d: DatosProducto) -> dict:
    return d.model_dump(exclude={"current_stock"}) | {
        "purchase_price": a_centavos(d.purchase_price), "sale_price": a_centavos(d.sale_price)}


def _guardar_producto(s: Session):
    try:
        s.commit()
    except IntegrityError:
        s.rollback()
        raise Falla(409, "sku_taken", "Ya hay un producto con ese código.", {"sku": "Ya se usa en otro producto"})


@router.get("/products", tags=["Productos"])
def listar_productos(q: Quien = Depends(personal(LIMITADO)), s: Session = Depends(db)):
    return [_producto(p) for p in s.scalars(select(Producto).where(Producto.gym_id == q.gym_id).order_by(Producto.name))]


@router.post("/products/create", tags=["Productos"], status_code=201)
def crear_producto(d: ProductoNuevo, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    _buscar(s, Proveedor, q.gym_id, d.supplier_id, "ese proveedor")
    p = Producto(id=nuevo_id(), gym_id=q.gym_id, current_stock=0, **_para_guardar(d))
    s.add(p)
    try:
        s.flush()
    except IntegrityError:
        s.rollback()
        raise Falla(409, "sku_taken", "Ya hay un producto con ese código.", {"sku": "Ya se usa en otro producto"})
    if d.current_stock:
        _mover(s, q.gym_id, p.id, d.current_stock, "entrada", "Existencias iniciales", q.name,
               proveedor=d.supplier_id, costo=p.purchase_price)
    _guardar_producto(s)
    return _producto(p)


@router.patch("/products/update/{id}", tags=["Productos"])
def cambiar_producto(id: str, d: DatosProducto, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = _buscar(s, Producto, q.gym_id, id, "ese producto")
    _buscar(s, Proveedor, q.gym_id, d.supplier_id, "ese proveedor")
    for campo, valor in _para_guardar(d).items():
        setattr(p, campo, valor)
    _guardar_producto(s)
    return _producto(p)


@router.delete("/products/delete/{id}", tags=["Productos"], status_code=204)
def quitar_producto(id: str, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = _buscar(s, Producto, q.gym_id, id, "ese producto")
    if s.scalar(select(Detalle.id).where(Detalle.product_id == id).limit(1)):
        raise Falla(409, "product_sold", "Ya se vendió alguna vez. Márcalo como descontinuado.")
    s.delete(p)
    s.commit()
    return Response(status_code=204)


# ---------- Inventario ----------

def _mover(s: Session, gym_id: str, producto_id: str, cambio: int, tipo: str, motivo: str, por: str, *,
           proveedor: str | None = None, costo: int | None = None, venta: str | None = None) -> Movimiento:
    """Cambia las existencias y anota el movimiento en la misma transacción."""
    movido = s.execute(update(Producto).where(
        Producto.id == producto_id, Producto.gym_id == gym_id, Producto.current_stock + cambio >= 0)
        .values(current_stock=Producto.current_stock + cambio).execution_options(synchronize_session=False))
    p = _buscar(s, Producto, gym_id, producto_id, "ese producto")
    s.refresh(p)
    if not movido.rowcount:
        raise Falla(409, "out_of_stock", f"De {p.name} solo quedan {p.current_stock}.")
    m = Movimiento(id=nuevo_id(), gym_id=gym_id, product_id=producto_id, movement_type=tipo, quantity=cambio,
                   stock_after=p.current_stock, reason=motivo, supplier_id=proveedor, unit_cost=costo, sale_id=venta,
                   responsible=por, movement_date=ahora())
    s.add(m)
    return m


class DatosMovimiento(Entrada):
    product_id: str
    movement_type: Literal["entrada", "salida", "ajuste", "devolucion"]
    quantity: int = Field(ge=0, le=100_000)
    reason: Annotated[str, StringConstraints(min_length=3, max_length=200)]
    supplier_id: str | None = None
    unit_cost: Monto | None = None

    @model_validator(mode="after")
    def cantidad(self):
        if self.movement_type != "ajuste" and not self.quantity:
            raise ValueError("La cantidad debe ser mayor a 0")
        return self


def _movimiento(m: Movimiento, producto: str, proveedor: str | None) -> dict:
    return {"id": m.id, "product_id": m.product_id, "product": producto, "movement_type": m.movement_type,
            "quantity": m.quantity, "stock_after": m.stock_after, "reason": m.reason, "supplier": proveedor,
            "unit_cost": a_bs(m.unit_cost) if m.unit_cost else None, "responsible": m.responsible,
            "movement_date": m.movement_date}


@router.get("/inventory", tags=["Inventario"])
def listar_movimientos(q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db), product_id: str | None = None,
                       limit: int = Query(100, ge=1, le=500)):
    consulta = select(Movimiento, Producto.name, Proveedor.name).join(Producto, Producto.id == Movimiento.product_id) \
        .outerjoin(Proveedor, Proveedor.id == Movimiento.supplier_id).where(Movimiento.gym_id == q.gym_id)
    if product_id:
        consulta = consulta.where(Movimiento.product_id == product_id)
    return [_movimiento(*fila) for fila in s.execute(consulta.order_by(Movimiento.movement_date.desc()).limit(limit))]


@router.post("/inventory/create", tags=["Inventario"], status_code=201)
def registrar_movimiento(d: DatosMovimiento, q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    """Entrada: compra a un proveedor. Salida: merma o uso propio. Ajuste: lo que se contó en el estante."""
    p = s.scalar(select(Producto).where(Producto.id == d.product_id, Producto.gym_id == q.gym_id).with_for_update())
    if not p:
        raise no_encontrado("ese producto")
    proveedor = _buscar(s, Proveedor, q.gym_id, d.supplier_id, "ese proveedor") if d.supplier_id else None
    cambio = {"entrada": d.quantity, "devolucion": d.quantity, "salida": -d.quantity,
              "ajuste": d.quantity - p.current_stock}[d.movement_type]
    costo = a_centavos(d.unit_cost) if d.unit_cost and d.movement_type == "entrada" else None
    m = _mover(s, q.gym_id, p.id, cambio, d.movement_type, d.reason, q.name,
               proveedor=proveedor.id if proveedor else None, costo=costo)
    s.commit()
    return _movimiento(m, p.name, proveedor.name if proveedor else None)


# ---------- Ventas ----------

class Articulo(Entrada):
    product_id: str
    quantity: int = Field(gt=0, le=1000)


class DatosVenta(Entrada):
    client_id: str | None = None
    nfc_id: Tarjeta | None = None
    items: list[Articulo] = Field(min_length=1, max_length=50)
    payment_method: Literal["saldo", "efectivo", "qr", "tarjeta", "transferencia"]
    notes: Annotated[str, StringConstraints(max_length=500)] = ""


def _venta(v: Venta) -> dict:
    return {"id": v.id, "client_id": v.client_id, "client_name": v.client_name, "payment_method": v.payment_method,
            "notes": v.notes, "total_amount": a_bs(v.total_amount), "status": v.status, "seller": v.seller,
            "sale_date": v.sale_date, "items": [
                {"product_id": i.product_id, "name": i.name, "quantity": i.quantity, "unit_price": a_bs(i.unit_price)}
                for i in v.items]}


def _concepto(v: Venta) -> str:
    texto = ", ".join(f"{i.quantity} × {i.name}" if i.quantity > 1 else i.name for i in v.items)
    return texto if len(texto) <= 200 else texto[:197] + "..."


@router.post("/purchases/create", tags=["Ventas"], status_code=201)
def vender(d: DatosVenta, q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    """Aparta los productos, cobra y recién entonces da la venta por hecha.

    El precio sale siempre de la base de datos, nunca de lo que mande la pantalla.
    """
    cliente = llamar("socios", "ficha", gym_id=q.gym_id, member_id=d.client_id, nfc_id=d.nfc_id) \
        if d.client_id or d.nfc_id else None
    if d.payment_method == "saldo" and not cliente:
        raise Falla(422, "member_required", "Para pagar con saldo hay que elegir al miembro.", {"client_id": "Elige al miembro"})

    cantidades: dict[str, int] = {}
    for i in d.items:
        cantidades[i.product_id] = cantidades.get(i.product_id, 0) + i.quantity
    v = Venta(id=nuevo_id(), gym_id=q.gym_id, client_id=cliente["member_id"] if cliente else None,
              client_name=cliente["name"] if cliente else "", payment_method=d.payment_method, notes=d.notes,
              total_amount=0, status="pendiente", seller=q.name, sale_date=ahora())
    # Siempre en el mismo orden, para que dos ventas a la vez no se bloqueen entre sí.
    for producto_id, cantidad in sorted(cantidades.items()):
        p = _buscar(s, Producto, q.gym_id, producto_id, "ese producto")
        if p.status != "activo":
            raise Falla(409, "discontinued", f"{p.name} ya no se vende.")
        _mover(s, q.gym_id, p.id, -cantidad, "salida", "Venta", q.name, venta=v.id)
        v.items.append(Detalle(product_id=p.id, name=p.name, quantity=cantidad, unit_price=p.sale_price))
        v.total_amount += p.sale_price * cantidad
    s.add(v)
    s.commit()
    saldo = _cobrar(s, v)
    return _venta(v) | {"balance": a_bs(saldo) if saldo is not None else None}


def _cobrar(s: Session, v: Venta) -> int | None:
    try:
        r = llamar("socios", "cobrar", gym_id=v.gym_id, member_id=v.client_id, monto=v.total_amount,
                   metodo=v.payment_method, categoria="product", concepto=_concepto(v), por=v.seller, referencia=f"venta-{v.id}")
    except SinRespuesta:
        # No se sabe si se cobró: queda pendiente y se vuelve a pedir con la misma referencia, que no cobra dos veces.
        return None
    except Falla:
        _reponer(s, v, "Venta sin cobrar")
        v.status = "cancelada"
        s.commit()
        raise
    v.status = "completada"
    s.commit()
    return r["balance"]


def _reponer(s: Session, v: Venta, motivo: str):
    for i in sorted(v.items, key=lambda i: i.product_id):
        _mover(s, v.gym_id, i.product_id, i.quantity, "devolucion", motivo, v.seller, venta=v.id)


def _terminar_pendientes(s: Session, gym_id: str):
    """Vuelve a intentar las ventas que quedaron a medias porque el servicio de socios no respondía."""
    for v in s.scalars(select(Venta).where(Venta.gym_id == gym_id, Venta.status == "pendiente",
                                           Venta.sale_date < ahora() - timedelta(seconds=20))
                       .with_for_update(skip_locked=True).limit(5)).all():
        try:
            _cobrar(s, v)
        except Falla:
            pass


@router.get("/purchases", tags=["Ventas"])
def listar_ventas(q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db), search: str = "",
                  page: int = Query(1, ge=1), size: int = Query(20, ge=1, le=100)):
    _terminar_pendientes(s, q.gym_id)
    consulta = select(Venta).where(Venta.gym_id == q.gym_id)
    if search.strip():
        texto = search.strip()
        consulta = consulta.where(or_(Venta.client_name.icontains(texto, autoescape=True),
                                      Venta.items.any(Detalle.name.icontains(texto, autoescape=True))))
    total = s.scalar(select(func.count()).select_from(consulta.subquery()))
    ventas = s.scalars(consulta.options(selectinload(Venta.items)).order_by(Venta.sale_date.desc(), Venta.id)
                       .offset((page - 1) * size).limit(size))
    return {"items": [_venta(v) for v in ventas], "total": total, "page": page, "pages": max(1, -(-total // size))}


@router.post("/purchases/{id}/refund", tags=["Ventas"])
def devolver(id: str, q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    """Devuelve la venta entera: los productos al estante y el dinero, si fue con saldo, al miembro."""
    v = s.scalar(select(Venta).where(Venta.id == id, Venta.gym_id == q.gym_id).with_for_update())
    if not v:
        raise no_encontrado("esa venta")
    if v.status != "completada":
        raise Falla(409, "not_refundable", "Solo se devuelve una venta completada.")
    llamar("socios", "devolver", referencia=f"venta-{v.id}")  # repetirlo no devuelve dos veces
    _reponer(s, v, "Devolución del cliente")
    v.status = "devuelta"
    s.commit()
    return _venta(v)


@router.get("/store/summary", tags=["Ventas"])
def resumen(q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    """Lo que hay que mirar hoy: qué reponer y cuánto vale lo que está en el estante."""
    productos = s.scalars(select(Producto).where(Producto.gym_id == q.gym_id, Producto.status == "activo")).all()
    return {"low_stock": [{"id": p.id, "name": p.name, "current_stock": p.current_stock, "min_stock": p.min_stock}
                          for p in sorted(productos, key=lambda p: p.current_stock - p.min_stock) if p.current_stock <= p.min_stock],
            "stock_value": a_bs(sum(p.current_stock * p.purchase_price for p in productos))}
