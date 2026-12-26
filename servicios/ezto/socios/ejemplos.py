import random
from datetime import time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..comun.base import ahora
from ..comun.datos import hoy, mas_meses, momento
from ..comun.ejemplos import EVENTO, GYM, INSCRITOS, id_de, miembros, ventas
from .modelos import Acceso, Alerta, Membresia, Miembro, Pago, Plan, Promocion, Visita

PLANES = [
    ("Mensual", "Acceso a pesas y cardio todos los días del mes.", 120, 1, 250, ["Pesas", "Cardio", "Casillero"]),
    ("Estudiante", "Para quienes traen su carnet universitario vigente.", 25, 1, 180, ["Pesas", "Cardio"]),
    ("Trimestral", "Tres meses con clases grupales incluidas.", 80, 3, 660, ["Pesas", "Cardio", "Clases grupales"]),
    ("Semestral", "Seis meses con clases y una evaluación física.", 60, 6, 1200,
     ["Pesas", "Cardio", "Clases grupales", "Evaluación física"]),
]


def cargar(s: Session):
    if s.scalar(select(Plan.id).limit(1)):
        return
    azar = random.Random(7)
    planes = [Plan(id=id_de(f"plan-{i}"), gym_id=GYM, name=n, description=d, capacity=c, duration_months=m,
                   price=p * 100, services_offered=servicios) for i, (n, d, c, m, p, servicios) in enumerate(PLANES)]
    s.add_all(planes)
    s.flush()
    _promociones(s, planes)

    saldo_gastado = {}
    for v in ventas():
        if v.cliente and v.metodo == "saldo":
            saldo_gastado[v.cliente.id] = saldo_gastado.get(v.cliente.id, 0) + v.total
    for i in INSCRITOS:
        saldo_gastado[miembros()[i].id] = saldo_gastado.get(miembros()[i].id, 0) + EVENTO[1] * 100

    fichas, coberturas = [], {}
    for i, e in enumerate(miembros()):
        # Se cargó en cuotas redondas lo que después gastó, y a veces le sobra algo.
        gastado = saldo_gastado.get(e.id, 0)
        sobra = 30000 if i == 0 else azar.choice((0, 0, 2000, 5000, 10000))
        cargado = -(-(gastado + sobra) // 5000) * 5000
        m = Miembro(id=e.id, gym_id=GYM, user_id=id_de("cuenta-miembro") if i == 0 else None, number=f"EZ-{1001 + i}",
                    name=e.name, email=e.email, phone=f"7{azar.randint(1000000, 9999999)}", join_date=e.ingreso,
                    nfc_id=None if i % 9 == 8 else f"04{azar.getrandbits(48):012X}" if i else "04A1B2C3D4E5F6",
                    status="activo", balance=cargado - gastado)
        fichas.append(m)
        s.add(m)
        s.flush()
        if cargado:
            s.add(_pago(e.id, e.name, "topup", "Recarga de saldo", cargado, azar.choice(("efectivo", "qr")),
                        momento(e.ingreso, time(10, azar.randint(0, 59)))))
        coberturas[e.id] = _membresias(s, azar, i, e, planes)
    fichas[17].status = "suspendido"

    _visitas(s, azar, fichas, coberturas)
    for v in ventas():
        s.add(_pago(v.cliente.id if v.cliente else None, v.cliente.name if v.cliente else "Venta en mostrador", "product",
                    v.concepto, v.total, v.metodo, v.momento, por=v.vendedor, referencia=f"venta-{v.id}"))
    for i in INSCRITOS:
        e = miembros()[i]
        s.add(_pago(e.id, e.name, "event", EVENTO[0], EVENTO[1] * 100, "saldo", ahora() - timedelta(days=2, hours=i),
                    por=e.name, referencia=f"reserva-{id_de(f'inscrito-{i}')}"))
    s.commit()


def _pago(member_id, nombre, categoria, concepto, monto, metodo, cuando, por="Diego Quispe", **extra) -> Pago:
    extra = {"reference": extra.pop("referencia", None), "status": "completed"} | extra
    return Pago(gym_id=GYM, member_id=member_id, name=nombre, category=categoria, concept=concepto, amount=monto,
                method=metodo, timestamp=min(cuando, ahora()), registered_by=por, **extra)


def _promociones(s: Session, planes: list[Plan]):
    dia = hoy()
    s.add_all([
        Promocion(gym_id=GYM, name="Primer mes más barato", description="20 % de descuento para quien se inscribe por primera vez.",
                  start_date=dia - timedelta(days=40), end_date=dia + timedelta(days=50), discount_type="percentage",
                  discount_value=20, applicable_to="new_users", auto_apply=True, promo_code=None, status=True),
        Promocion(gym_id=GYM, name="Trimestre con regalo", description="Un mes gratis al pagar el plan trimestral con el código.",
                  start_date=dia - timedelta(days=10), end_date=dia + timedelta(days=30), discount_type="free_month",
                  discount_value=1, applicable_to="specific_plan", plan_id=planes[2].id, auto_apply=False,
                  promo_code="TRIMESTRE", status=True),
        Promocion(gym_id=GYM, name="Vuelta al gimnasio", description="50 Bs menos en cualquier plan, ya terminada.",
                  start_date=dia - timedelta(days=120), end_date=dia - timedelta(days=90), discount_type="fixed",
                  discount_value=50, applicable_to="all_users", auto_apply=False, promo_code="VUELTA", status=True),
    ])
    s.flush()


def _membresias(s: Session, azar, i, e, planes) -> list[tuple]:
    """Renovaciones seguidas desde que entró. Uno de cada siete la dejó vencer; dos esperan que se les cobre."""
    if i in (39, 41):
        u = Membresia(id=id_de(f"membresia-{i}-0"), gym_id=GYM, member_id=e.id, plan_id=planes[0].id, start_date=hoy(),
                      end_date=mas_meses(hoy(), 1) - timedelta(days=1), months=1, status="pending", final_price=25000)
        s.add(u)
        s.flush()
        s.add(_pago(e.id, e.name, "membership", "Mensual", 25000, "efectivo", ahora() - timedelta(hours=i - 35), por=e.name,
                    status="pending", membership_id=u.id))
        return []
    plan = planes[azar.choices(range(4), (5, 2, 3, 1))[0]] if i else planes[2]
    abandona = i % 7 == 6
    inicio, tramos, n = e.ingreso, [], 0
    while inicio <= hoy():
        fin = mas_meses(inicio, plan.duration_months) - timedelta(days=1)
        if abandona and fin >= hoy():
            fin = hoy() - timedelta(days=azar.randint(3, 15))
            if fin <= inicio:
                break
        u = Membresia(id=id_de(f"membresia-{i}-{n}"), gym_id=GYM, member_id=e.id, plan_id=plan.id, start_date=inicio,
                      end_date=fin, months=plan.duration_months, status="active", final_price=plan.price, auto_renew=i % 4 == 0)
        s.add(u)
        s.flush()
        s.add(_pago(e.id, e.name, "membership", plan.name, plan.price, azar.choice(("efectivo", "qr", "tarjeta")),
                    momento(inicio, time(azar.randint(7, 19), azar.randint(0, 59))), membership_id=u.id))
        tramos.append((inicio, fin, plan.name))
        if abandona and fin < hoy() and azar.random() < 0.5:
            break
        inicio, n = fin + timedelta(days=1), n + 1
    return tramos


def _visitas(s: Session, azar, fichas, coberturas):
    horas, pesos = zip((6, 5), (7, 9), (8, 6), (9, 3), (10, 2), (11, 2), (12, 4), (13, 3), (15, 2), (16, 4), (17, 7),
                       (18, 11), (19, 12), (20, 7))
    for atras in range(180, -1, -1):
        dia = hoy() - timedelta(days=atras)
        if dia.weekday() == 6:
            continue
        for m in fichas:
            plan = next((p for a, b, p in coberturas[m.id] if a <= dia <= b), None)
            if not plan or azar.random() > (0.25 if dia.weekday() == 5 else 0.5):
                continue
            entrada = momento(dia, time(azar.choices(horas, pesos)[0], azar.randint(0, 59)))
            salida = entrada + timedelta(minutes=azar.randint(45, 110))
            if entrada > ahora():
                continue
            _visita(s, m, plan, entrada, salida if salida < ahora() else None, con_registro=atras < 10)
    _negados(s, fichas)


def _visita(s: Session, m: Miembro, plan: str, entrada, salida, con_registro: bool):
    s.add(Visita(gym_id=GYM, member_id=m.id, name=m.name, plan=plan, entrada=entrada, salida=salida))
    if con_registro:
        medio = {"nfc_id": m.nfc_id, "device_type": "card" if m.nfc_id else "manual"}
        s.add(Acceso(gym_id=GYM, member_id=m.id, name=m.name, timestamp=entrada, status="granted", kind="entry", **medio))
        if salida:
            s.add(Acceso(gym_id=GYM, member_id=m.id, name=m.name, timestamp=salida, status="granted", kind="exit", **medio))


def _negados(s: Session, fichas):
    vencido = next(m for i, m in enumerate(fichas) if i % 7 == 6)
    for miembro, motivo, horas, tarjeta, por in ((None, "unknown_card", 5, "04FF10C2B7A380", None),
                                                 (vencido, "expired", 20, vencido.nfc_id, None),
                                                 (fichas[17], "suspended", 52, fichas[17].nfc_id, "Diego Quispe")):
        datos = dict(gym_id=GYM, member_id=miembro.id if miembro else None, name=miembro.name if miembro else "Desconocido",
                     nfc_id=tarjeta, timestamp=ahora() - timedelta(hours=horas))
        s.add(Acceso(**datos, status="denied", reason=motivo, device_type="card"))
        s.add(Alerta(**datos, type=motivo, resolved_by=por))
