import csv
import io
from datetime import date, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response
from pydantic import Field, StringConstraints, model_validator
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..comun.base import abrir, dependencia
from ..comun.datos import (LA_PAZ, Correo, Entrada, Monto, Nombre, Tarjeta, Telefono, a_bs, a_centavos, dia_de, hoy, mas_meses,
                           momento)
from ..comun.errores import Falla, no_encontrado
from ..comun.interno import interna, llamar
from ..comun.seguridad import COMPLETO, ESTANDAR, LIMITADO, Quien, personal, quien, socio
from . import reglas
from .modelos import Acceso, Alerta, Membresia, Miembro, Pago, Plan, Promocion, Visita

router = APIRouter()
db = dependencia("socios")

Metodo = Literal["saldo", "efectivo", "qr", "tarjeta", "transferencia"]


# ---------- Miembros ----------

class DatosMiembro(Entrada):
    name: Nombre
    email: Correo
    phone: Telefono = ""
    status: Literal["activo", "inactivo", "suspendido"] = "activo"
    nfc_id: Tarjeta | None = None


def _miembro(s: Session, m: Miembro, u: Membresia | None = None) -> dict:
    u = u or reglas.ultima(s, m.id)
    return {
        "id": m.id, "number": m.number, "name": m.name, "email": m.email, "phone": m.phone, "nfc_id": m.nfc_id,
        "status": m.status, "join_date": m.join_date, "balance": a_bs(m.balance), "has_account": m.user_id is not None,
        "plan": s.get(Plan, u.plan_id).name if u else None, "end_date": u.end_date if u else None,
    }


def _guardar_miembro(s: Session):
    try:
        s.commit()
    except IntegrityError as e:
        s.rollback()
        if "nfc" in str(e.orig):
            raise Falla(409, "card_taken", "Esa tarjeta ya es de otro miembro.", {"nfc_id": "Ya es de otro miembro"})
        raise Falla(409, "email_taken", "Ya hay un miembro con ese correo.", {"email": "Ya hay un miembro con ese correo"})


@router.get("/members", tags=["Miembros"])
def listar_miembros(q: Quien = Depends(personal(LIMITADO)), s: Session = Depends(db)):
    # Una sola consulta para la última membresía de cada uno: la lista puede tener cientos.
    ultimas: dict[str, Membresia] = {}
    for u in s.scalars(select(Membresia).where(Membresia.gym_id == q.gym_id, Membresia.status == "active")
                       .order_by(Membresia.end_date)):
        ultimas[u.member_id] = u
    planes = {p.id: p.name for p in s.scalars(select(Plan).where(Plan.gym_id == q.gym_id))}
    lista = []
    for m in s.scalars(select(Miembro).where(Miembro.gym_id == q.gym_id).order_by(Miembro.name)):
        u = ultimas.get(m.id)
        lista.append({
            "id": m.id, "number": m.number, "name": m.name, "email": m.email, "phone": m.phone, "nfc_id": m.nfc_id,
            "status": m.status, "join_date": m.join_date, "balance": a_bs(m.balance) if q.nivel >= ESTANDAR else None,
            "has_account": m.user_id is not None, "plan": planes[u.plan_id] if u else None,
            "end_date": u.end_date if u else None,
        })
    return lista


@router.get("/members/me", tags=["Mi cuenta"])
def mi_ficha(q: Quien = Depends(socio), s: Session = Depends(db)):
    m = reglas.buscar_miembro(s, q.gym_id, q.member_id)
    u = reglas.vigente(s, m.id)
    pendiente = s.scalar(select(Membresia).where(Membresia.member_id == m.id, Membresia.status == "pending"))
    inicio = momento(hoy().replace(day=1))
    return _miembro(s, m) | {
        "active": u is not None, "auto_renew": u.auto_renew if u else False, "membership_id": u.id if u else None,
        "pending_plan": s.get(Plan, pendiente.plan_id).name if pendiente else None,
        "inside": s.scalar(select(func.count()).select_from(Visita).where(
            Visita.member_id == m.id, *reglas.adentro(q.gym_id))) > 0,
        "visits_this_month": s.scalar(select(func.count()).select_from(Visita).where(
            Visita.member_id == m.id, Visita.entrada >= inicio)),
    }


@router.get("/members/me/visits", tags=["Mi cuenta"])
def mis_visitas(q: Quien = Depends(socio), s: Session = Depends(db)):
    return [{"id": v.id, "entry": v.entrada, "exit": v.salida} for v in s.scalars(
        select(Visita).where(Visita.member_id == q.member_id).order_by(Visita.entrada.desc()).limit(30))]


@router.post("/members/create", tags=["Miembros"], status_code=201)
def crear_miembro(d: DatosMiembro, q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    m = Miembro(gym_id=q.gym_id, number=reglas.numero_nuevo(s, q.gym_id), join_date=hoy(), **d.model_dump())
    s.add(m)
    _guardar_miembro(s)
    return _miembro(s, m)


@router.patch("/members/update/{id}", tags=["Miembros"])
def cambiar_miembro(id: str, d: DatosMiembro, q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    m = reglas.buscar_miembro(s, q.gym_id, id)
    if m.user_id and d.email != m.email:
        raise Falla(409, "email_locked", "Tiene una cuenta con ese correo; no se puede cambiar desde aquí.",
                    {"email": "Tiene una cuenta con ese correo"})
    for campo, valor in d.model_dump().items():
        setattr(m, campo, valor)
    _guardar_miembro(s)
    return _miembro(s, m)


@router.delete("/members/delete/{id}", tags=["Miembros"], status_code=204)
def quitar_miembro(id: str, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    m = reglas.buscar_miembro(s, q.gym_id, id)
    if m.balance:
        raise Falla(409, "has_balance", "Todavía tiene saldo. Devuélveselo antes de eliminarlo.")
    if s.scalar(select(func.count()).select_from(Visita).where(Visita.member_id == id, *reglas.adentro(q.gym_id))):
        raise Falla(409, "still_inside", "Está dentro del gimnasio. Registra su salida primero.")
    if m.user_id:
        llamar("cuentas", "quitar_cuenta", gym_id=q.gym_id, member_id=id)
    llamar("agenda", "quitar_reservas", gym_id=q.gym_id, member_id=id)
    for pago in s.scalars(select(Pago).where(Pago.member_id == id, Pago.status == "pending")):
        pago.status = "cancelled"
    s.delete(m)  # los pagos y visitas quedan con el nombre, para que las cuentas no cambien
    s.commit()
    return Response(status_code=204)


# ---------- Planes ----------

class DatosPlan(Entrada):
    name: Nombre
    description: Annotated[str, StringConstraints(min_length=10, max_length=255)]
    capacity: int = Field(gt=0, le=100_000)
    duration_months: int = Field(gt=0, le=36)
    price: Monto
    services_offered: list[Annotated[str, StringConstraints(min_length=1, max_length=80)]] = Field(min_length=1, max_length=12)
    active: bool = True


def _plan(p: Plan, ocupados: int) -> dict:
    return {"id": p.id, "name": p.name, "description": p.description, "capacity": p.capacity,
            "duration_months": p.duration_months, "price": a_bs(p.price), "services_offered": p.services_offered,
            "active": p.active, "members": ocupados}


def _buscar_plan(s: Session, gym_id: str, id: str) -> Plan:
    p = s.get(Plan, id)
    if not p or p.gym_id != gym_id:
        raise no_encontrado("ese plan")
    return p


def _planes(s: Session, gym_id: str) -> list[dict]:
    ocupados = dict(s.execute(select(Membresia.plan_id, func.count(func.distinct(Membresia.member_id))).where(
        Membresia.gym_id == gym_id, Membresia.status == "active", Membresia.end_date >= hoy())
        .group_by(Membresia.plan_id)).tuples().all())
    return [_plan(p, ocupados.get(p.id, 0)) for p in
            s.scalars(select(Plan).where(Plan.gym_id == gym_id).order_by(Plan.duration_months, Plan.price))]


@router.get("/plans", tags=["Planes"])
def listar_planes(q: Quien = Depends(quien), s: Session = Depends(db)):
    planes = _planes(s, q.gym_id)
    return [p for p in planes if p["active"]] if q.es_socio else planes


@router.post("/plans/create", tags=["Planes"], status_code=201)
def crear_plan(d: DatosPlan, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = Plan(gym_id=q.gym_id, **d.model_dump() | {"price": a_centavos(d.price)})
    s.add(p)
    s.commit()
    return _plan(p, 0)


@router.patch("/plans/update/{id}", tags=["Planes"])
def cambiar_plan(id: str, d: DatosPlan, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = _buscar_plan(s, q.gym_id, id)
    for campo, valor in (d.model_dump() | {"price": a_centavos(d.price)}).items():
        setattr(p, campo, valor)
    s.commit()
    return next(x for x in _planes(s, q.gym_id) if x["id"] == id)


@router.delete("/plans/delete/{id}", tags=["Planes"], status_code=204)
def quitar_plan(id: str, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = _buscar_plan(s, q.gym_id, id)
    if s.scalar(select(Membresia.id).where(Membresia.plan_id == id).limit(1)):
        raise Falla(409, "plan_in_use", "Hay miembros que usaron este plan. Puedes dejar de ofrecerlo.")
    if s.scalar(select(Promocion.id).where(Promocion.plan_id == id).limit(1)):
        raise Falla(409, "plan_in_use", "Hay una promoción para este plan. Elimínala primero.")
    s.delete(p)
    s.commit()
    return Response(status_code=204)


# ---------- Promociones ----------

class DatosPromocion(Entrada):
    name: Annotated[str, StringConstraints(min_length=3, max_length=50)]
    description: Annotated[str, StringConstraints(min_length=10, max_length=255)]
    start_date: date
    end_date: date
    discount_type: Literal["percentage", "fixed", "free_month"]
    discount_value: int = Field(gt=0, le=10_000)
    applicable_to: Literal["all_users", "new_users", "loyal_users", "specific_plan"]
    plan_id: str | None = None
    auto_apply: bool
    promo_code: Annotated[str, StringConstraints(to_upper=True, pattern=r"^[A-Za-z0-9\-]{3,20}$")] | None = None
    status: bool = True

    @model_validator(mode="after")
    def coherente(self):
        if self.end_date < self.start_date:
            raise ValueError("La fecha final es anterior a la de inicio")
        if self.discount_type == "percentage" and self.discount_value > 100:
            raise ValueError("El porcentaje no puede pasar de 100")
        if self.discount_type == "free_month" and self.discount_value > 12:
            raise ValueError("Como máximo 12 meses gratis")
        if self.applicable_to == "specific_plan" and not self.plan_id:
            raise ValueError("Elige a qué plan se aplica")
        if self.applicable_to != "specific_plan":
            self.plan_id = None
        if not self.auto_apply and not self.promo_code:
            raise ValueError("Pon un código o marca que se aplique sola")
        return self


def _promocion(p: Promocion) -> dict:
    return {c: getattr(p, c) for c in ("id", *DatosPromocion.model_fields)}


def _buscar_promocion(s: Session, gym_id: str, id: str) -> Promocion:
    p = s.get(Promocion, id)
    if not p or p.gym_id != gym_id:
        raise no_encontrado("esa promoción")
    return p


def _revisar_promocion(s: Session, gym_id: str, d: DatosPromocion, id: str = ""):
    if d.plan_id:
        _buscar_plan(s, gym_id, d.plan_id)
    if d.promo_code and s.scalar(select(Promocion.id).where(
            Promocion.gym_id == gym_id, Promocion.promo_code == d.promo_code, Promocion.id != id)):
        raise Falla(409, "code_taken", "Ya hay una promoción con ese código.", {"promo_code": "Ya se usa en otra"})


@router.get("/promotions", tags=["Promociones"])
def listar_promociones(q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    return [_promocion(p) for p in s.scalars(
        select(Promocion).where(Promocion.gym_id == q.gym_id).order_by(Promocion.end_date.desc()))]


@router.post("/promotions/create", tags=["Promociones"], status_code=201)
def crear_promocion(d: DatosPromocion, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    _revisar_promocion(s, q.gym_id, d)
    p = Promocion(gym_id=q.gym_id, **d.model_dump())
    s.add(p)
    s.commit()
    return _promocion(p)


@router.patch("/promotions/update/{id}", tags=["Promociones"])
def cambiar_promocion(id: str, d: DatosPromocion, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = _buscar_promocion(s, q.gym_id, id)
    _revisar_promocion(s, q.gym_id, d, id)
    for campo, valor in d.model_dump().items():
        setattr(p, campo, valor)
    s.commit()
    return _promocion(p)


@router.delete("/promotions/delete/{id}", tags=["Promociones"], status_code=204)
def quitar_promocion(id: str, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    s.delete(_buscar_promocion(s, q.gym_id, id))
    s.commit()
    return Response(status_code=204)


# ---------- Membresías de cada miembro ----------

class DeQuien(Entrada):
    """El personal elige al miembro o pasa su tarjeta; un miembro siempre actúa por sí mismo."""

    member_id: str | None = None
    nfc_id: Tarjeta | None = None


def _para(s: Session, q: Quien, d: DeQuien, bloquear=False) -> Miembro:
    if q.es_socio:
        return reglas.buscar_miembro(s, q.gym_id, q.member_id, bloquear)
    if d.nfc_id:
        m = s.scalar(select(Miembro).where(Miembro.gym_id == q.gym_id, Miembro.nfc_id == d.nfc_id))
        if not m:
            raise Falla(404, "unknown_card", "Esa tarjeta no es de ningún miembro.")
        return m
    if not d.member_id:
        raise Falla(422, "member_required", "Elige a un miembro.", {"member_id": "Elige a un miembro"})
    return reglas.buscar_miembro(s, q.gym_id, d.member_id, bloquear)


class Cotizacion(DeQuien):
    plan_id: str
    promo_code: Annotated[str, StringConstraints(max_length=20)] = ""


class Venta(Cotizacion):
    method: Metodo
    auto_renew: bool = False
    pay_later: bool = False


def _membresia(s: Session, u: Membresia) -> dict:
    vencida = u.status == "active" and u.end_date < hoy()
    return {"id": u.id, "member_id": u.member_id, "plan_id": u.plan_id, "plan": s.get(Plan, u.plan_id).name,
            "start_date": u.start_date, "end_date": u.end_date, "status": "expired" if vencida else u.status,
            "final_price": a_bs(u.final_price), "auto_renew": u.auto_renew}


@router.post("/memberships/quote", tags=["Membresías"])
def cotizar(d: Cotizacion, q: Quien = Depends(quien), s: Session = Depends(db)):
    plan = _buscar_plan(s, q.gym_id, d.plan_id)
    c = reglas.cotizar(s, _para(s, q, d), plan, d.promo_code)
    return {"plan": plan.name, "list_price": a_bs(plan.price), "price": a_bs(c["price"]), "months": c["months"],
            "promotion": c["promotion"].name if c["promotion"] else None}


@router.post("/memberships/create", tags=["Membresías"], status_code=201)
def vender(d: Venta, q: Quien = Depends(quien), s: Session = Depends(db)):
    if q.es_socio:
        if d.method != "saldo" and not d.pay_later:
            raise Falla(422, "invalid_data", "Desde tu cuenta puedes pagar con saldo o dejarlo para recepción.")
    elif q.nivel < ESTANDAR:
        raise Falla(403, "forbidden", "Tu cuenta no tiene permiso para esto.")
    m = _para(s, q, d, bloquear=True)
    u, pago = reglas.vender_membresia(s, m, _buscar_plan(s, q.gym_id, d.plan_id), metodo=d.method, por=q.name,
                                      codigo=d.promo_code, renovar=d.auto_renew, pagada=not d.pay_later)
    s.commit()
    return {"membership": _membresia(s, u), "payment": _pago(pago), "balance": a_bs(m.balance), "name": m.name}


@router.get("/memberships/member/{member_id}", tags=["Membresías"])
def membresias_de(member_id: str, q: Quien = Depends(quien), s: Session = Depends(db)):
    if q.es_socio and member_id != q.member_id:
        raise Falla(403, "forbidden", "Tu cuenta no tiene permiso para esto.")
    reglas.buscar_miembro(s, q.gym_id, member_id)
    return [_membresia(s, u) for u in s.scalars(
        select(Membresia).where(Membresia.member_id == member_id).order_by(Membresia.end_date.desc()))]


class Renovacion(Entrada):
    auto_renew: bool


@router.patch("/memberships/update/{id}", tags=["Membresías"])
def cambiar_renovacion(id: str, d: Renovacion, q: Quien = Depends(quien), s: Session = Depends(db)):
    u = s.get(Membresia, id)
    if not u or u.gym_id != q.gym_id or (q.es_socio and u.member_id != q.member_id):
        raise no_encontrado("esa membresía")
    if not q.es_socio and q.nivel < ESTANDAR:
        raise Falla(403, "forbidden", "Tu cuenta no tiene permiso para esto.")
    u.auto_renew = d.auto_renew
    s.commit()
    return _membresia(s, u)


# ---------- Pagos ----------

def _pago(p: Pago) -> dict:
    return {"id": p.id, "member_id": p.member_id, "name": p.name, "category": p.category, "concept": p.concept,
            "amount": a_bs(p.amount), "method": p.method, "status": p.status, "registered_by": p.registered_by,
            "timestamp": p.timestamp}


def _buscar_pago(s: Session, gym_id: str, id: str) -> Pago:
    p = s.scalar(select(Pago).where(Pago.id == id, Pago.gym_id == gym_id).with_for_update())
    if not p:
        raise no_encontrado("ese pago")
    return p


@router.get("/payments", tags=["Pagos"])
def listar_pagos(q: Quien = Depends(quien), s: Session = Depends(db), member_id: str | None = None,
                 status: Literal["completed", "pending", "refunded", "cancelled"] | None = None, search: str = "",
                 page: int = Query(1, ge=1), size: int = Query(20, ge=1, le=100)):
    consulta = select(Pago).where(Pago.gym_id == q.gym_id)
    if q.es_socio:
        member_id = q.member_id
    elif q.nivel < ESTANDAR:
        raise Falla(403, "forbidden", "Tu cuenta no tiene permiso para esto.")
    if member_id:
        consulta = consulta.where(Pago.member_id == member_id)
    if status:
        consulta = consulta.where(Pago.status == status)
    if search.strip():
        consulta = consulta.where(or_(Pago.name.icontains(search.strip(), autoescape=True),
                                      Pago.concept.icontains(search.strip(), autoescape=True)))
    total = s.scalar(select(func.count()).select_from(consulta.subquery()))
    pagos = s.scalars(consulta.order_by(Pago.timestamp.desc(), Pago.id).offset((page - 1) * size).limit(size))
    return {"items": [_pago(p) for p in pagos], "total": total, "page": page, "pages": max(1, -(-total // size))}


class Recarga(DeQuien):
    amount: Monto
    method: Metodo


@router.post("/payments/topup", tags=["Pagos"], status_code=201)
def recargar(d: Recarga, q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    m = _para(s, q, d)
    pago = reglas.recargar(s, m, a_centavos(d.amount), d.method, q.name)
    s.commit()
    return {"payment": _pago(pago), "balance": a_bs(m.balance), "name": m.name}


@router.post("/payments/withdraw", tags=["Pagos"], status_code=201)
def retirar(d: Recarga, q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    m = _para(s, q, d)
    pago = reglas.retirar(s, m, a_centavos(d.amount), d.method, q.name)
    s.commit()
    return {"payment": _pago(pago), "balance": a_bs(m.balance), "name": m.name}


class Confirmacion(Entrada):
    method: Metodo


@router.post("/payments/{id}/confirm", tags=["Pagos"])
def confirmar(id: str, d: Confirmacion, q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    p = _buscar_pago(s, q.gym_id, id)
    reglas.confirmar_pago(s, p, d.method, q.name)
    s.commit()
    return _pago(p)


@router.post("/payments/{id}/cancel", tags=["Pagos"])
def cancelar(id: str, q: Quien = Depends(quien), s: Session = Depends(db)):
    """Anula un pago pendiente. El miembro puede anular el que él mismo pidió."""
    p = _buscar_pago(s, q.gym_id, id)
    if (q.es_socio and p.member_id != q.member_id) or (not q.es_socio and q.nivel < ESTANDAR):
        raise Falla(403, "forbidden", "Tu cuenta no tiene permiso para esto.")
    if p.status != "pending":
        raise Falla(409, "not_pending", "Ese pago ya no está pendiente.")
    p.status = "cancelled"
    s.get(Membresia, p.membership_id).status = "cancelled"
    s.commit()
    return _pago(p)


@router.post("/payments/{id}/refund", tags=["Pagos"])
def devolver(id: str, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = _buscar_pago(s, q.gym_id, id)
    if p.category in ("product", "event"):
        raise Falla(409, "refund_elsewhere", "Las ventas se devuelven desde la tienda y los eventos cancelando la reserva.")
    reglas.devolver(s, p)
    s.commit()
    return _pago(p)


# ---------- Tarjetas y acceso ----------

class PedidoCodigo(Entrada):
    member_id: str


@router.post("/nfc/pairing-code", tags=["Acceso"], status_code=201)
def pedir_codigo(d: PedidoCodigo, q: Quien = Depends(personal(ESTANDAR)), s: Session = Depends(db)):
    c = reglas.codigo_para(s, reglas.buscar_miembro(s, q.gym_id, d.member_id))
    s.commit()
    return {"pairing_code": c.code, "expires_at": c.created_at + timedelta(minutes=reglas.MINUTOS_CODIGO)}


class Vinculo(Entrada):
    pairing_code: Annotated[str, StringConstraints(max_length=10)]
    nfc_id: Tarjeta


@router.post("/nfc/link", tags=["Acceso"])
def vincular(d: Vinculo, q: Quien = Depends(personal(LIMITADO)), s: Session = Depends(db)):
    m = reglas.vincular(s, q.gym_id, d.pairing_code, d.nfc_id)
    s.commit()
    return {"member_id": m.id, "name": m.name, "nfc_id": m.nfc_id}


@router.post("/nfc/access", tags=["Acceso"])
def pasar(d: DeQuien, q: Quien = Depends(personal(LIMITADO)), s: Session = Depends(db)):
    if not d.nfc_id and not d.member_id:
        raise Falla(422, "member_required", "Pasa una tarjeta o elige a un miembro.")
    r = reglas.pasar(s, q.gym_id, nfc_id=d.nfc_id, member_id=d.member_id)
    s.commit()
    return r


@router.get("/nfc/access/logs", tags=["Acceso"])
def accesos(q: Quien = Depends(personal(LIMITADO)), s: Session = Depends(db), limit: int = Query(50, ge=1, le=200)):
    return [{c: getattr(a, c) for c in ("id", "member_id", "name", "nfc_id", "timestamp", "status", "kind", "reason",
                                        "device_type")}
            for a in s.scalars(select(Acceso).where(Acceso.gym_id == q.gym_id).order_by(Acceso.timestamp.desc()).limit(limit))]


@router.get("/nfc/access/alerts", tags=["Acceso"])
def alertas(q: Quien = Depends(personal(LIMITADO)), s: Session = Depends(db)):
    """Las que faltan revisar y, después, las últimas ya revisadas."""
    return [{c: getattr(a, c) for c in ("id", "member_id", "name", "type", "nfc_id", "timestamp", "resolved_by")}
            for a in s.scalars(select(Alerta).where(Alerta.gym_id == q.gym_id)
                               .order_by(Alerta.resolved_by.is_not(None), Alerta.timestamp.desc()).limit(100))]


@router.post("/nfc/access/alerts/{id}/resolve", tags=["Acceso"])
def resolver(id: str, q: Quien = Depends(personal(LIMITADO)), s: Session = Depends(db)):
    a = s.get(Alerta, id)
    if not a or a.gym_id != q.gym_id:
        raise no_encontrado("esa alerta")
    a.resolved_by = a.resolved_by or q.name
    s.commit()
    return {"id": a.id, "resolved_by": a.resolved_by}


# ---------- Panel y reportes ----------

def _neto(categorias=("membership", "product", "event")):
    """Ingresos: lo que se vendió. Una recarga no cuenta hasta que se gasta, para no sumarla dos veces."""
    return Pago.status == "completed", Pago.category.in_(categorias)


def _meses(cuantos: int) -> list[date]:
    primero = hoy().replace(day=1)
    return [mas_meses(primero, -i) for i in range(cuantos - 1, -1, -1)]


@router.get("/dashboard", tags=["Panel"])
def panel(q: Quien = Depends(personal(LIMITADO)), s: Session = Depends(db), start: date | None = None,
          end: date | None = None):
    fin = min(end or hoy(), hoy())
    inicio = start or fin - timedelta(days=13)
    if not timedelta(0) <= fin - inicio <= timedelta(days=366):
        raise Falla(422, "bad_range", "Elige un rango de hasta un año.")
    por_dia = {inicio + timedelta(days=i): 0 for i in range((fin - inicio).days + 1)}
    for (entrada,) in s.execute(select(Visita.entrada).where(
            Visita.gym_id == q.gym_id, Visita.entrada >= momento(inicio), Visita.entrada < momento(fin + timedelta(days=1)))):
        por_dia[dia_de(entrada)] += 1
    ingresos = s.scalar(select(func.coalesce(func.sum(Pago.amount), 0)).where(
        Pago.gym_id == q.gym_id, *_neto(), Pago.timestamp >= momento(inicio), Pago.timestamp < momento(fin + timedelta(days=1))))
    contar = lambda *c: s.scalar(select(func.count()).where(*c))
    return {
        "start": inicio, "end": fin,
        "active_members": s.scalar(select(func.count(func.distinct(Membresia.member_id))).where(
            Membresia.gym_id == q.gym_id, Membresia.status == "active", Membresia.start_date <= hoy(), Membresia.end_date >= hoy())),
        "inside": contar(*reglas.adentro(q.gym_id)),
        "revenue": a_bs(ingresos) if q.nivel >= ESTANDAR else None,
        "pending_payments": contar(Pago.gym_id == q.gym_id, Pago.status == "pending"),
        "today_visits": contar(Visita.gym_id == q.gym_id, Visita.entrada >= momento(hoy())),
        "open_alerts": contar(Alerta.gym_id == q.gym_id, Alerta.resolved_by.is_(None)),
        "activity": [{"day": d, "total": n} for d, n in por_dia.items()],
        "recent": [{"id": v.id, "name": v.name, "plan": v.plan, "entry": v.entrada, "exit": v.salida}
                   for v in s.scalars(select(Visita).where(Visita.gym_id == q.gym_id).order_by(Visita.entrada.desc()).limit(6))],
    }


def _resumen_mensual(s: Session, gym_id: str, cuantos: int) -> list[dict]:
    filas = []
    for mes in _meses(cuantos):
        siguiente = mas_meses(mes, 1)
        desde, hasta = momento(mes), momento(siguiente)
        ultimo = min(siguiente - timedelta(days=1), hoy())
        visitas = s.scalar(select(func.count()).where(Visita.gym_id == gym_id, Visita.entrada >= desde, Visita.entrada < hasta))
        filas.append({
            "month": mes.strftime("%Y-%m"),
            "members": s.scalar(select(func.count(func.distinct(Membresia.member_id))).where(
                Membresia.gym_id == gym_id, Membresia.status == "active", Membresia.start_date <= ultimo, Membresia.end_date >= ultimo)),
            "new_members": s.scalar(select(func.count()).where(
                Miembro.gym_id == gym_id, Miembro.join_date >= mes, Miembro.join_date < siguiente)),
            "revenue": a_bs(s.scalar(select(func.coalesce(func.sum(Pago.amount), 0)).where(
                Pago.gym_id == gym_id, *_neto(), Pago.timestamp >= desde, Pago.timestamp < hasta))),
            "visits": visitas,
            "avg_attendance": round(visitas / ((ultimo - mes).days + 1), 1),
        })
    return filas


@router.get("/dashboard/analytics", tags=["Panel"])
def analitica(q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db), months: int = Query(6, ge=1, le=24)):
    horas = dict.fromkeys(range(6, 23), 0)
    for (entrada,) in s.execute(select(Visita.entrada).where(
            Visita.gym_id == q.gym_id, Visita.entrada >= momento(hoy() - timedelta(days=30)))):
        hora = entrada.astimezone(LA_PAZ).hour
        horas[hora] = horas.get(hora, 0) + 1
    return {"months": _resumen_mensual(s, q.gym_id, months),
            "peak_hours": [{"hour": h, "visits": n} for h, n in sorted(horas.items())]}


CABECERAS = {
    "financial": ["Fecha", "Miembro", "Tipo", "Concepto", "Método", "Estado", "Monto (Bs)", "Registró"],
    "attendance": ["Fecha", "Miembro", "Plan", "Entrada", "Salida"],
    "membership": ["Miembro", "Plan", "Desde", "Hasta", "Estado", "Precio (Bs)"],
}
EN_PALABRAS = {"membership": "Membresía", "product": "Producto", "event": "Evento", "topup": "Recarga", "withdrawal": "Retiro",
               "completed": "Completado", "pending": "Pendiente", "refunded": "Devuelto", "cancelled": "Anulado",
               "active": "Activa", "saldo": "Saldo", "efectivo": "Efectivo", "qr": "QR", "tarjeta": "Tarjeta",
               "transferencia": "Transferencia"}


def _celda(valor) -> str:
    """Un texto que empieza como fórmula se guarda como texto, para que la hoja de cálculo no lo ejecute."""
    texto = str(valor)
    return "'" + texto if texto[:1] in "=+-@\t\r" and not isinstance(valor, (int, float)) else texto


@router.get("/reports/{tipo}", tags=["Reportes"])
def reporte(tipo: Literal["financial", "attendance", "membership"], start: date, end: date, format: Literal["json", "csv"] = "json",
            q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    if not timedelta(0) <= end - start <= timedelta(days=366):
        raise Falla(422, "bad_range", "Elige un rango de hasta un año.")
    desde, hasta = momento(start), momento(end + timedelta(days=1))
    hora = lambda t: t.astimezone(LA_PAZ).strftime("%H:%M") if t else ""
    if tipo == "financial":
        pagos = s.scalars(select(Pago).where(Pago.gym_id == q.gym_id, Pago.timestamp >= desde, Pago.timestamp < hasta)
                          .order_by(Pago.timestamp)).all()
        filas = [[dia_de(p.timestamp).isoformat(), p.name, EN_PALABRAS[p.category], p.concept,
                  EN_PALABRAS[p.method], EN_PALABRAS[p.status], a_bs(p.amount), p.registered_by] for p in pagos]
        total = a_bs(sum(p.amount for p in pagos if p.status == "completed" and p.category not in ("topup", "withdrawal")))
    elif tipo == "attendance":
        visitas = s.scalars(select(Visita).where(Visita.gym_id == q.gym_id, Visita.entrada >= desde, Visita.entrada < hasta)
                            .order_by(Visita.entrada)).all()
        filas = [[dia_de(v.entrada).isoformat(), v.name, v.plan, hora(v.entrada), hora(v.salida)] for v in visitas]
        total = len(visitas)
    else:
        membresias = s.execute(select(Membresia, Miembro.name, Plan.name).join(Miembro, Miembro.id == Membresia.member_id)
                               .join(Plan, Plan.id == Membresia.plan_id).where(
            Membresia.gym_id == q.gym_id, Membresia.start_date <= end, Membresia.end_date >= start)
            .order_by(Membresia.start_date, Miembro.name)).all()
        filas = [[nombre, plan, u.start_date.isoformat(), u.end_date.isoformat(),
                  "Vencida" if u.status == "active" and u.end_date < hoy() else EN_PALABRAS[u.status].replace("Anulado", "Anulada"),
                  a_bs(u.final_price)] for u, nombre, plan in membresias]
        total = len(filas)
    if format == "json":
        return {"columns": CABECERAS[tipo], "rows": filas[-200:], "count": len(filas), "total": total}
    texto = io.StringIO()
    escribir = csv.writer(texto)
    escribir.writerow(CABECERAS[tipo])
    escribir.writerows([[_celda(c) for c in fila] for fila in filas])
    # La marca al inicio hace que Excel lea bien los acentos.
    return Response("\ufeff" + texto.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{tipo}-{start}-{end}.csv"'})


# ---------- Lo que piden los otros servicios ----------

@interna(router, "socios", "alta")
def alta(gym_id: str, user_id: str, name: str, email: str, phone: str, number: str, birth_date: str,
         gender: str | None, goals: list, activities: list) -> dict:
    """Une una cuenta nueva con la ficha del miembro.

    Si recepción ya lo había inscrito, pide además su número: así nadie se queda con la ficha y el saldo de otro
    solo por conocer su correo.
    """
    with abrir("socios") as s:
        m = s.scalar(select(Miembro).where(Miembro.gym_id == gym_id, Miembro.email == email).with_for_update())
        if m and (m.user_id or m.number != number):
            raise Falla(409, "number_needed", "Ese correo ya es de un miembro. Escribe el número que te dieron en recepción.",
                        {"membership_number": "Pídelo en recepción"})
        if not m:
            if number:
                raise Falla(422, "bad_number", "No hay un miembro con ese número y ese correo.",
                            {"membership_number": "No coincide con tu correo"})
            m = Miembro(gym_id=gym_id, email=email, number=reglas.numero_nuevo(s, gym_id), join_date=hoy(), balance=0)
            s.add(m)
        m.user_id, m.name, m.phone = user_id, name, phone
        m.birth_date, m.gender, m.goals, m.activities = date.fromisoformat(birth_date), gender, goals, activities
        _guardar_miembro(s)
        return {"member_id": m.id}


@interna(router, "socios", "soltar")
def soltar(member_id: str, user_id: str) -> dict:
    with abrir("socios") as s:
        m = s.get(Miembro, member_id)
        if m and m.user_id == user_id:
            m.user_id = None
            s.commit()
    return {}


@interna(router, "socios", "perfil")
def perfil(gym_id: str, member_id: str, name: str, phone: str) -> dict:
    with abrir("socios") as s:
        m = reglas.buscar_miembro(s, gym_id, member_id)
        m.name, m.phone = name, phone
        s.commit()
    return {}


@interna(router, "socios", "ficha")
def ficha(gym_id: str, member_id: str | None = None, nfc_id: str | None = None, dia: str | None = None) -> dict:
    """Datos mínimos de un miembro y si su membresía sirve en una fecha."""
    with abrir("socios") as s:
        if nfc_id:
            m = s.scalar(select(Miembro).where(Miembro.gym_id == gym_id, Miembro.nfc_id == nfc_id))
            if not m:
                raise Falla(404, "unknown_card", "Esa tarjeta no es de ningún miembro.")
        else:
            m = reglas.buscar_miembro(s, gym_id, member_id)
        vale = reglas.vigente(s, m.id, date.fromisoformat(dia) if dia else None) is not None
        return {"member_id": m.id, "name": m.name, "covered": vale and m.status != "suspendido"}


@interna(router, "socios", "cobrar")
def cobrar(gym_id: str, member_id: str | None, monto: int, metodo: str, categoria: str, concepto: str, por: str,
           referencia: str) -> dict:
    """Cobra una vez por referencia: repetir el pedido devuelve el mismo cobro."""
    with abrir("socios") as s:
        previo = s.scalar(select(Pago).where(Pago.reference == referencia))
        if not previo:
            m = reglas.buscar_miembro(s, gym_id, member_id) if member_id else None
            try:
                previo = reglas.cobrar(s, gym_id=gym_id, miembro=m, monto=monto, metodo=metodo, categoria=categoria,
                                       concepto=concepto, por=por, referencia=referencia)
                s.commit()
            except IntegrityError:  # el mismo pedido llegó dos veces a la vez
                s.rollback()
                previo = s.scalar(select(Pago).where(Pago.reference == referencia))
        saldo = s.get(Miembro, member_id).balance if member_id else None
        return {"payment_id": previo.id, "balance": saldo, "name": previo.name}


@interna(router, "socios", "devolver")
def devolver_cobro(referencia: str) -> dict:
    with abrir("socios") as s:
        pago = s.scalar(select(Pago).where(Pago.reference == referencia).with_for_update())
        if pago:
            reglas.devolver(s, pago)
            s.commit()
    return {}
