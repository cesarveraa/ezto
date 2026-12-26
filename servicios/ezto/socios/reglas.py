"""Reglas de membresías, promociones, dinero y acceso. Aquí no hay nada de HTTP."""

import secrets
from datetime import date, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..comun.base import ahora, nuevo_id
from ..comun.datos import hoy, mas_meses
from ..comun.errores import Falla, no_encontrado
from .modelos import Acceso, Alerta, CodigoNfc, Membresia, Miembro, Pago, Plan, Promocion, Visita

METODOS = ("saldo", "efectivo", "qr", "tarjeta", "transferencia")
MINUTOS_CODIGO = 5
SEGUNDOS_REPETIDA = 5
HORAS_VISITA = 16
LETRAS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # sin las que se confunden al leer


# ---------- Miembros ----------

def buscar_miembro(s: Session, gym_id: str, id: str, bloquear=False) -> Miembro:
    m = s.scalar(select(Miembro).where(Miembro.id == id, Miembro.gym_id == gym_id).with_for_update() if bloquear
                 else select(Miembro).where(Miembro.id == id, Miembro.gym_id == gym_id))
    if not m:
        raise no_encontrado("ese miembro")
    return m


def numero_nuevo(s: Session, gym_id: str) -> str:
    while True:
        numero = "EZ-" + "".join(secrets.choice(LETRAS) for _ in range(6))
        if not s.scalar(select(Miembro.id).where(Miembro.gym_id == gym_id, Miembro.number == numero)):
            return numero


# ---------- Dinero ----------

def cobrar(s: Session, *, gym_id: str, miembro: Miembro | None, monto: int, metodo: str, categoria: str,
           concepto: str, por: str, nombre: str = "", referencia: str | None = None,
           membresia: str | None = None, estado: str = "completed") -> Pago:
    """Registra un cobro. Con método `saldo` descuenta del saldo, y nunca lo deja en negativo."""
    if estado == "completed" and metodo == "saldo" and monto:
        _mover_saldo(s, miembro, -monto)
    pago = Pago(id=nuevo_id(), gym_id=gym_id, member_id=miembro.id if miembro else None,
                name=miembro.name if miembro else nombre or "Venta en mostrador", category=categoria,
                concept=concepto, amount=monto, method=metodo, status=estado, reference=referencia,
                membership_id=membresia, registered_by=por, timestamp=ahora())
    s.add(pago)
    s.flush()
    return pago


def _mover_saldo(s: Session, miembro: Miembro | None, monto: int):
    if not miembro:
        raise Falla(422, "member_required", "Para pagar con saldo hay que elegir al miembro.")
    # La condición va dentro del UPDATE: dos cobros a la vez no pueden gastar el mismo saldo.
    movido = s.execute(update(Miembro).where(Miembro.id == miembro.id, Miembro.balance + monto >= 0)
                       .values(balance=Miembro.balance + monto).execution_options(synchronize_session=False))
    if not movido.rowcount:
        raise Falla(409, "insufficient_balance", "El saldo no alcanza.")
    s.refresh(miembro)


def recargar(s: Session, miembro: Miembro, monto: int, metodo: str, por: str) -> Pago:
    if metodo == "saldo":
        raise Falla(422, "invalid_data", "Elige cómo pagó la recarga.")
    _mover_saldo(s, miembro, monto)
    return cobrar(s, gym_id=miembro.gym_id, miembro=miembro, monto=monto, metodo=metodo, categoria="topup",
                  concepto="Recarga de saldo", por=por)


def retirar(s: Session, miembro: Miembro, monto: int, metodo: str, por: str) -> Pago:
    """Le devuelve al miembro el saldo que no va a usar."""
    if metodo == "saldo":
        raise Falla(422, "invalid_data", "Elige cómo se le devolvió el dinero.")
    _mover_saldo(s, miembro, -monto)
    return cobrar(s, gym_id=miembro.gym_id, miembro=miembro, monto=monto, metodo=metodo, categoria="withdrawal",
                  concepto="Retiro de saldo", por=por)


def devolver(s: Session, pago: Pago):
    """Marca un cobro como devuelto. Lo que se pagó con saldo vuelve al saldo."""
    if pago.status == "refunded":
        return
    if pago.status != "completed":
        raise Falla(409, "not_refundable", "Ese pago no se completó.")
    if pago.category == "withdrawal":
        raise Falla(409, "not_refundable", "Un retiro no se devuelve; registra una recarga.")
    miembro = s.get(Miembro, pago.member_id) if pago.member_id else None
    if pago.category == "topup":
        _mover_saldo(s, miembro, -pago.amount)
    elif pago.method == "saldo" and miembro and pago.amount:
        _mover_saldo(s, miembro, pago.amount)
    pago.status = "refunded"
    if pago.membership_id and (membresia := s.get(Membresia, pago.membership_id)):
        membresia.status = "cancelled"


# ---------- Promociones ----------

def _aplica(s: Session, p: Promocion, miembro: Miembro, plan: Plan) -> bool:
    if p.plan_id and p.plan_id != plan.id:
        return False
    if p.applicable_to in ("new_users", "loyal_users"):
        anteriores = s.scalar(select(func.count()).select_from(Membresia).where(
            Membresia.member_id == miembro.id, Membresia.status == "active"))
        return anteriores == 0 if p.applicable_to == "new_users" else anteriores >= 3
    return True


def _con_descuento(p: Promocion, plan: Plan) -> tuple[int, int]:
    """Precio final en centavos y meses que recibe."""
    if p.discount_type == "percentage":
        return round(plan.price * (100 - p.discount_value) / 100), plan.duration_months
    if p.discount_type == "fixed":
        return max(0, plan.price - p.discount_value * 100), plan.duration_months
    return plan.price, plan.duration_months + p.discount_value


def cotizar(s: Session, miembro: Miembro, plan: Plan, codigo: str = "") -> dict:
    """Busca la promoción que más conviene: la del código, si se dio uno, o la mejor de las automáticas."""
    vigentes = select(Promocion).where(
        Promocion.gym_id == miembro.gym_id, Promocion.status.is_(True),
        Promocion.start_date <= hoy(), Promocion.end_date >= hoy())
    codigo = codigo.strip().upper()
    if codigo:
        p = s.scalar(vigentes.where(Promocion.promo_code == codigo))
        if not p or not _aplica(s, p, miembro, plan):
            raise Falla(422, "bad_promo_code", "Ese código no existe, venció o no aplica a este plan.",
                        {"promo_code": "No aplica"})
        candidatas = [p]
    else:
        candidatas = [p for p in s.scalars(vigentes.where(Promocion.auto_apply.is_(True)))
                      if _aplica(s, p, miembro, plan)]
    opciones = [(plan.price, plan.duration_months, None)] + [(*_con_descuento(p, plan), p) for p in candidatas]
    precio, meses, promo = min(opciones, key=lambda o: o[0] / o[1])  # el mes más barato
    return {"price": precio, "months": meses, "promotion": promo}


# ---------- Membresías ----------

def vigente(s: Session, member_id: str, dia: date | None = None) -> Membresia | None:
    dia = dia or hoy()
    return s.scalar(select(Membresia).where(
        Membresia.member_id == member_id, Membresia.status == "active",
        Membresia.start_date <= dia, Membresia.end_date >= dia).order_by(Membresia.end_date.desc()))


def ultima(s: Session, member_id: str) -> Membresia | None:
    return s.scalar(select(Membresia).where(Membresia.member_id == member_id, Membresia.status == "active")
                    .order_by(Membresia.end_date.desc()))


def _inicio(s: Session, member_id: str) -> date:
    """Una renovación empieza cuando termina la anterior: nadie pierde días por pagar antes."""
    anterior = ultima(s, member_id)
    return max(hoy(), anterior.end_date + timedelta(days=1)) if anterior else hoy()


def _comprobar_cupo(s: Session, plan: Plan, member_id: str):
    s.scalar(select(Plan.id).where(Plan.id == plan.id).with_for_update())
    ocupados = s.scalar(select(func.count(func.distinct(Membresia.member_id))).where(
        Membresia.plan_id == plan.id, Membresia.status == "active", Membresia.end_date >= hoy(),
        Membresia.member_id != member_id))
    if ocupados >= plan.capacity:
        raise Falla(409, "plan_full", f"{plan.name} ya no tiene cupos.")


def vender_membresia(s: Session, miembro: Miembro, plan: Plan, *, metodo: str, por: str, codigo: str = "",
                     renovar: bool = False, pagada: bool = True) -> tuple[Membresia, Pago]:
    if miembro.status == "suspendido":
        raise Falla(409, "member_suspended", "El miembro está suspendido.")
    if not plan.active:
        raise Falla(409, "plan_inactive", "Ese plan ya no se ofrece.")
    if not pagada and s.scalar(select(Membresia.id).where(Membresia.member_id == miembro.id, Membresia.status == "pending")):
        raise Falla(409, "already_pending", "Ya hay una membresía esperando el pago.")
    _comprobar_cupo(s, plan, miembro.id)
    precio = cotizar(s, miembro, plan, codigo)
    inicio = _inicio(s, miembro.id)
    membresia = Membresia(
        id=nuevo_id(), gym_id=miembro.gym_id, member_id=miembro.id, plan_id=plan.id, start_date=inicio,
        end_date=mas_meses(inicio, precio["months"]) - timedelta(days=1), status="active" if pagada else "pending",
        months=precio["months"], promotion_id=precio["promotion"].id if precio["promotion"] else None, final_price=precio["price"],
        auto_renew=renovar)
    s.add(membresia)
    s.flush()
    pago = cobrar(s, gym_id=miembro.gym_id, miembro=miembro, monto=precio["price"], metodo=metodo,
                  categoria="membership", concepto=plan.name, por=por, membresia=membresia.id,
                  estado="completed" if pagada else "pending")
    if pagada and miembro.status == "inactivo":
        miembro.status = "activo"
    return membresia, pago


def confirmar_pago(s: Session, pago: Pago, metodo: str, por: str):
    """Completa un pago pendiente y pone a correr la membresía desde hoy, no desde que se pidió."""
    if pago.status != "pending":
        raise Falla(409, "not_pending", "Ese pago ya no está pendiente.")
    miembro = buscar_miembro(s, pago.gym_id, pago.member_id)
    if metodo == "saldo" and pago.amount:
        _mover_saldo(s, miembro, -pago.amount)
    membresia = s.get(Membresia, pago.membership_id)
    plan = s.get(Plan, membresia.plan_id)
    _comprobar_cupo(s, plan, miembro.id)
    membresia.start_date = _inicio(s, miembro.id)
    membresia.end_date = mas_meses(membresia.start_date, membresia.months) - timedelta(days=1)
    membresia.status = "active"
    pago.status, pago.method, pago.registered_by, pago.timestamp = "completed", metodo, por, ahora()
    if miembro.status == "inactivo":
        miembro.status = "activo"


def _renovar_sola(s: Session, miembro: Miembro) -> Membresia | None:
    """Al llegar con la membresía vencida, se renueva con el saldo si el miembro lo había pedido.

    Se cobra al entrar y no por calendario: quien dejó de venir no sigue pagando.
    """
    anterior = ultima(s, miembro.id)
    if not anterior or not anterior.auto_renew:
        return None
    try:
        with s.begin_nested():
            nueva, _ = vender_membresia(s, miembro, s.get(Plan, anterior.plan_id), metodo="saldo",
                                        por="Renovación automática", renovar=True)
            return nueva
    except Falla:
        return None


# ---------- Acceso ----------

MOTIVOS = {
    "unknown_card": "Tarjeta desconocida",
    "suspended": "Miembro suspendido",
    "no_membership": "No tiene membresía",
    "expired": "La membresía venció",
}


def _negar(s: Session, gym_id: str, motivo: str, miembro: Miembro | None, nfc_id: str | None, medio: str) -> dict:
    nombre = miembro.name if miembro else "Desconocido"
    datos = dict(gym_id=gym_id, member_id=miembro.id if miembro else None, name=nombre, nfc_id=nfc_id)
    s.add(Acceso(**datos, status="denied", reason=motivo, device_type=medio))
    s.add(Alerta(**datos, type=motivo))
    return {"access_granted": False, "name": nombre, "reason": motivo, "message": MOTIVOS[motivo]}


def pasar(s: Session, gym_id: str, *, nfc_id: str | None = None, member_id: str | None = None) -> dict:
    """Pasa una tarjeta por la puerta: la primera vez entra, la siguiente sale."""
    medio = "card" if nfc_id else "manual"
    consulta = select(Miembro).where(Miembro.gym_id == gym_id).with_for_update()
    miembro = s.scalar(consulta.where(Miembro.nfc_id == nfc_id) if nfc_id else consulta.where(Miembro.id == member_id))
    if not miembro:
        if member_id:
            raise no_encontrado("ese miembro")
        return _negar(s, gym_id, "unknown_card", None, nfc_id, medio)

    abierta = s.scalar(select(Visita).where(Visita.member_id == miembro.id, Visita.salida.is_(None),
                                            Visita.cerrada.is_(False)).order_by(Visita.entrada.desc()))
    if abierta and ahora() - abierta.entrada > timedelta(hours=HORAS_VISITA):
        abierta.cerrada = True
        abierta = None

    ultimo = s.scalar(select(Acceso).where(Acceso.member_id == miembro.id).order_by(Acceso.timestamp.desc()))
    repetida = ultimo and ultimo.status == "granted" and ahora() - ultimo.timestamp < timedelta(seconds=SEGUNDOS_REPETIDA)

    membresia = vigente(s, miembro.id)
    if not abierta and not repetida:  # para salir no se le exige nada a nadie
        if miembro.status == "suspendido":
            return _negar(s, gym_id, "suspended", miembro, nfc_id, medio)
        membresia = membresia or _renovar_sola(s, miembro)
        if not membresia:
            return _negar(s, gym_id, "expired" if ultima(s, miembro.id) else "no_membership", miembro, nfc_id, medio)

    plan = s.get(Plan, membresia.plan_id).name if membresia else ""
    respuesta = {"access_granted": True, "name": miembro.name, "plan": plan,
                 "end_date": membresia.end_date.isoformat() if membresia else None}
    if repetida:  # la tarjeta quedó apoyada en el lector
        return respuesta | {"kind": ultimo.kind, "repeated": True, "message": "Ya se registró"}
    if abierta:
        abierta.salida = ahora()
        tipo, minutos = "exit", int((abierta.salida - abierta.entrada).total_seconds() // 60)
        respuesta |= {"minutes": minutos, "message": "Salida registrada"}
    else:
        s.add(Visita(gym_id=gym_id, member_id=miembro.id, name=miembro.name, plan=plan, entrada=ahora()))
        tipo = "entry"
        respuesta |= {"message": "Entrada registrada"}
    s.add(Acceso(gym_id=gym_id, member_id=miembro.id, name=miembro.name, nfc_id=nfc_id, status="granted",
                 kind=tipo, device_type=medio, timestamp=ahora()))
    return respuesta | {"kind": tipo}


def adentro(gym_id: str):
    """Condición: visitas de quienes están ahora dentro del gimnasio."""
    return (Visita.gym_id == gym_id, Visita.salida.is_(None), Visita.cerrada.is_(False),
            Visita.entrada > ahora() - timedelta(hours=HORAS_VISITA))


# ---------- Tarjetas ----------

def codigo_para(s: Session, miembro: Miembro) -> CodigoNfc:
    s.query(CodigoNfc).filter((CodigoNfc.member_id == miembro.id) |
                              (CodigoNfc.created_at < ahora() - timedelta(minutes=MINUTOS_CODIGO))).delete()
    while True:
        code = "".join(secrets.choice(LETRAS) for _ in range(6))
        if not s.get(CodigoNfc, (code, miembro.gym_id)):
            break
    c = CodigoNfc(code=code, gym_id=miembro.gym_id, member_id=miembro.id, created_at=ahora())
    s.add(c)
    return c


def vincular(s: Session, gym_id: str, code: str, nfc_id: str) -> Miembro:
    c = s.get(CodigoNfc, (code.strip().upper(), gym_id))
    if not c or ahora() - c.created_at > timedelta(minutes=MINUTOS_CODIGO):
        raise Falla(404, "bad_pairing_code", "El código no existe o ya venció. Pide otro en recepción.")
    otro = s.scalar(select(Miembro).where(Miembro.gym_id == gym_id, Miembro.nfc_id == nfc_id))
    if otro and otro.id != c.member_id:
        raise Falla(409, "card_taken", "Esa tarjeta ya es de otro miembro.")
    miembro = buscar_miembro(s, gym_id, c.member_id)
    miembro.nfc_id = nfc_id
    s.delete(c)
    return miembro
