from datetime import date, datetime, time, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response
from pydantic import AfterValidator, Field, StringConstraints, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..comun.base import abrir, ahora, dependencia, nuevo_id
from ..comun.datos import LA_PAZ, Entrada, Nombre, a_bs, a_centavos, dia_de, hoy, momento
from ..comun.errores import Falla, no_encontrado
from ..comun.interno import SinRespuesta, interna, llamar
from ..comun.seguridad import COMPLETO, ESTANDAR, LIMITADO, Quien, personal, quien
from .modelos import Clase, Evento, Reserva

router = APIRouter()
db = dependencia("agenda")

DIAS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
DIAS_ADELANTE = 14
OCUPA = ("paying", "active", "completed")


def _hora(v: str) -> str:
    return time.fromisoformat(v).strftime("%H:%M")


Hora = Annotated[str, AfterValidator(_hora)]
Detalle = Annotated[str, StringConstraints(min_length=10, max_length=500)]
Persona = Annotated[str, StringConstraints(min_length=3, max_length=50)]
Lugar = Annotated[str, StringConstraints(max_length=50)]


# ---------- Clases ----------

class Sesion(Entrada):
    day: Literal[DIAS]
    start_time: Hora
    end_time: Hora

    @model_validator(mode="after")
    def orden(self):
        if self.end_time <= self.start_time:
            raise ValueError("La hora final debe ser posterior a la de inicio")
        return self


class DatosClase(Entrada):
    name: Nombre
    description: Detalle
    instructor: Persona
    capacity: int = Field(gt=0, le=1000)
    location: Lugar = ""
    status: bool = True
    sessions: list[Sesion] = Field(min_length=1, max_length=30)

    @model_validator(mode="after")
    def sin_repetir(self):
        inicios = [(x.day, x.start_time) for x in self.sessions]
        if len(set(inicios)) < len(inicios):
            raise ValueError("Hay dos sesiones el mismo día a la misma hora")
        self.sessions.sort(key=lambda x: (DIAS.index(x.day), x.start_time))
        return self


def _clase(c: Clase) -> dict:
    return {k: getattr(c, k) for k in ("id", "name", "description", "instructor", "capacity", "location", "status", "sessions")}


def _buscar(s: Session, modelo, gym_id: str, id: str, que: str, bloquear=False):
    consulta = select(modelo).where(modelo.id == id, modelo.gym_id == gym_id)
    x = s.scalar(consulta.with_for_update() if bloquear else consulta)
    if not x:
        raise no_encontrado(que)
    return x


@router.get("/classes", tags=["Clases"])
def listar_clases(q: Quien = Depends(quien), s: Session = Depends(db)):
    consulta = select(Clase).where(Clase.gym_id == q.gym_id).order_by(Clase.name)
    return [_clase(c) for c in s.scalars(consulta.where(Clase.status.is_(True)) if q.es_socio else consulta)]


@router.post("/classes/create", tags=["Clases"], status_code=201)
def crear_clase(d: DatosClase, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    c = Clase(gym_id=q.gym_id, **d.model_dump())
    s.add(c)
    s.commit()
    return _clase(c)


def _futuras(s: Session, clase: Clase):
    return s.scalars(select(Reserva).where(Reserva.class_id == clase.id, Reserva.status == "active",
                                           Reserva.reservation_date >= hoy())).all()


@router.patch("/classes/update/{id}", tags=["Clases"])
def cambiar_clase(id: str, d: DatosClase, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    c = _buscar(s, Clase, q.gym_id, id, "esa clase", bloquear=True)
    for campo, valor in d.model_dump().items():
        setattr(c, campo, valor)
    # Las reservas de un horario que ya no existe se cancelan, para que nadie llegue a una clase que no hay.
    horarios = {(x["day"], x["start_time"]) for x in c.sessions}
    canceladas = 0
    for r in _futuras(s, c):
        if not c.status or (DIAS[r.reservation_date.weekday()], r.start_time) not in horarios:
            r.status = "cancelled"
            canceladas += 1
    s.commit()
    return _clase(c) | {"cancelled_reservations": canceladas}


@router.delete("/classes/delete/{id}", tags=["Clases"], status_code=204)
def quitar_clase(id: str, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    c = _buscar(s, Clase, q.gym_id, id, "esa clase")
    if _futuras(s, c):
        raise Falla(409, "has_reservations", "Tiene reservas. Márcala como cancelada y se liberan.")
    s.delete(c)
    s.commit()
    return Response(status_code=204)


# ---------- Horario con cupos ----------

@router.get("/schedule", tags=["Reservas"])
def horario(q: Quien = Depends(quien), s: Session = Depends(db), start: date | None = None, days: int = Query(7, ge=1, le=14)):
    """Las sesiones de cada día, con los lugares que quedan y si quien pregunta ya reservó."""
    desde = start or hoy()
    hasta = desde + timedelta(days=days)
    reservas = s.scalars(select(Reserva).where(
        Reserva.gym_id == q.gym_id, Reserva.class_id.is_not(None), Reserva.status.in_(OCUPA),
        Reserva.reservation_date >= desde, Reserva.reservation_date < hasta)).all()
    ocupados: dict[tuple, int] = {}
    mias: dict[tuple, str] = {}
    for r in reservas:
        clave = (r.class_id, r.reservation_date, r.start_time)
        ocupados[clave] = ocupados.get(clave, 0) + 1
        if r.member_id == q.member_id:
            mias[clave] = r.id
    lista = []
    clases = s.scalars(select(Clase).where(Clase.gym_id == q.gym_id, Clase.status.is_(True))).all()
    for i in range(days):
        dia = desde + timedelta(days=i)
        for c in clases:
            for x in c.sessions:
                if x["day"] != DIAS[dia.weekday()]:
                    continue
                clave = (c.id, dia, x["start_time"])
                lista.append({
                    "class_id": c.id, "name": c.name, "instructor": c.instructor, "location": c.location, "date": dia,
                    "start_time": x["start_time"], "end_time": x["end_time"], "capacity": c.capacity,
                    "taken": ocupados.get(clave, 0), "reservation_id": mias.get(clave),
                    "started": momento(dia, time.fromisoformat(x["start_time"])) <= ahora(),
                })
    return sorted(lista, key=lambda x: (x["date"], x["start_time"], x["name"]))


# ---------- Eventos ----------

class DatosEvento(Entrada):
    name: Nombre
    description: Detalle
    organizer: Persona
    start_time: datetime
    end_time: datetime
    capacity: int = Field(gt=0, le=10_000)
    location: Lugar = ""
    event_type: Annotated[str, StringConstraints(max_length=30)] = ""
    price: float = Field(0, ge=0, le=100_000)
    status: bool = True

    @model_validator(mode="after")
    def orden(self):
        # Una hora sin zona es la hora de La Paz.
        self.start_time, self.end_time = (t if t.tzinfo else t.replace(tzinfo=LA_PAZ) for t in (self.start_time, self.end_time))
        if self.end_time <= self.start_time:
            raise ValueError("El final debe ser posterior al inicio")
        return self


def _evento(e: Evento, ocupados: int, mia: str | None = None) -> dict:
    return {k: getattr(e, k) for k in ("id", "name", "description", "organizer", "start_time", "end_time", "capacity",
                                       "location", "event_type", "status")} | {
        "price": a_bs(e.price), "taken": ocupados, "reservation_id": mia, "started": e.start_time <= ahora()}


def _ocupados(s: Session, evento_id: str) -> int:
    return s.scalar(select(func.count()).where(Reserva.event_id == evento_id, Reserva.status.in_(OCUPA)))


@router.get("/events", tags=["Eventos"])
def listar_eventos(q: Quien = Depends(quien), s: Session = Depends(db)):
    consulta = select(Evento).where(Evento.gym_id == q.gym_id).order_by(Evento.start_time.desc())
    if q.es_socio:
        consulta = consulta.where(Evento.status.is_(True), Evento.end_time > ahora())
    mias = dict(s.execute(select(Reserva.event_id, Reserva.id).where(
        Reserva.member_id == q.member_id, Reserva.event_id.is_not(None), Reserva.status.in_(OCUPA))).tuples().all()) if q.member_id else {}
    return [_evento(e, _ocupados(s, e.id), mias.get(e.id)) for e in s.scalars(consulta)]


@router.post("/events/create", tags=["Eventos"], status_code=201)
def crear_evento(d: DatosEvento, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    e = Evento(gym_id=q.gym_id, **d.model_dump() | {"price": a_centavos(d.price)})
    s.add(e)
    s.commit()
    return _evento(e, 0)


@router.patch("/events/update/{id}", tags=["Eventos"])
def cambiar_evento(id: str, d: DatosEvento, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    e = _buscar(s, Evento, q.gym_id, id, "ese evento", bloquear=True)
    if a_centavos(d.price) != e.price and _ocupados(s, id):
        raise Falla(409, "has_reservations", "Ya hay inscritos: el precio no se puede cambiar.", {"price": "Ya hay inscritos"})
    for campo, valor in (d.model_dump() | {"price": a_centavos(d.price)}).items():
        setattr(e, campo, valor)
    s.commit()
    if not e.status and e.start_time > ahora():  # se suspendió: a todos se les devuelve lo que pagaron
        for r in s.scalars(select(Reserva).where(Reserva.event_id == id, Reserva.status == "active")).all():
            _cancelar(s, r)
    return _evento(e, _ocupados(s, id))


@router.delete("/events/delete/{id}", tags=["Eventos"], status_code=204)
def quitar_evento(id: str, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    e = _buscar(s, Evento, q.gym_id, id, "ese evento")
    if _ocupados(s, id):
        raise Falla(409, "has_reservations", "Tiene inscritos. Márcalo como cancelado y se les devuelve lo pagado.")
    s.delete(e)
    s.commit()
    return Response(status_code=204)


# ---------- Reservas ----------

class DatosReserva(Entrada):
    member_id: str | None = None
    class_id: str | None = None
    event_id: str | None = None
    reservation_date: date | None = None
    start_time: Hora | None = None

    @model_validator(mode="after")
    def una_cosa(self):
        if bool(self.class_id) == bool(self.event_id):
            raise ValueError("Elige una clase o un evento")
        if self.class_id and not (self.reservation_date and self.start_time):
            raise ValueError("Falta la fecha y la hora de la clase")
        return self


def _reserva(s: Session, r: Reserva) -> dict:
    de = s.get(Clase, r.class_id) if r.class_id else s.get(Evento, r.event_id)
    return {"id": r.id, "member_id": r.member_id, "member_name": r.member_name, "class_id": r.class_id,
            "event_id": r.event_id, "name": de.name, "location": de.location, "reservation_date": r.reservation_date,
            "start_time": r.start_time, "status": r.status, "paid": a_bs(r.paid)}


def _comienza(r: Reserva) -> datetime:
    return momento(r.reservation_date, time.fromisoformat(r.start_time))


@router.get("/reservations", tags=["Reservas"])
def listar_reservas(q: Quien = Depends(quien), s: Session = Depends(db), class_id: str | None = None,
                    event_id: str | None = None, day: date | None = None, start_time: str | None = None):
    _terminar_pendientes(s, q.gym_id)
    consulta = select(Reserva).where(Reserva.gym_id == q.gym_id)
    if q.es_socio:
        consulta = consulta.where(Reserva.member_id == q.member_id)
    for columna, valor in ((Reserva.class_id, class_id), (Reserva.event_id, event_id),
                           (Reserva.reservation_date, day), (Reserva.start_time, start_time)):
        if valor:
            consulta = consulta.where(columna == valor)
    return [_reserva(s, r) for r in s.scalars(
        consulta.order_by(Reserva.reservation_date.desc(), Reserva.start_time.desc(), Reserva.member_name).limit(200))]


@router.post("/reservations/create", tags=["Reservas"], status_code=201)
def reservar(d: DatosReserva, q: Quien = Depends(quien), s: Session = Depends(db)):
    if not q.es_socio and q.nivel < ESTANDAR:
        raise Falla(403, "forbidden", "Tu cuenta no tiene permiso para esto.")
    member_id = q.member_id if q.es_socio else d.member_id
    if not member_id:
        raise Falla(422, "member_required", "Elige a un miembro.", {"member_id": "Elige a un miembro"})

    if d.class_id:
        dia, inicio = d.reservation_date, d.start_time
    else:
        e = _buscar(s, Evento, q.gym_id, d.event_id, "ese evento")
        dia, inicio = dia_de(e.start_time), e.start_time.astimezone(LA_PAZ).strftime("%H:%M")
    # Se pregunta antes de bloquear la clase, para no hacer esperar a los demás por otro servicio.
    ficha = llamar("socios", "ficha", gym_id=q.gym_id, member_id=member_id, dia=dia.isoformat())

    # El bloqueo evita que dos personas tomen a la vez el último lugar.
    if d.class_id:
        cosa = _buscar(s, Clase, q.gym_id, d.class_id, "esa clase", bloquear=True)
        if (DIAS[dia.weekday()], inicio) not in {(x["day"], x["start_time"]) for x in cosa.sessions}:
            raise Falla(409, "no_session", "No hay clase ese día a esa hora.")
        if dia > hoy() + timedelta(days=DIAS_ADELANTE):
            raise Falla(409, "too_early", f"Se reserva hasta con {DIAS_ADELANTE} días de anticipación.")
        if not ficha["covered"]:
            raise Falla(409, "no_membership", "Hace falta una membresía que cubra esa fecha.")
        mismo = (Reserva.class_id == d.class_id, Reserva.reservation_date == dia, Reserva.start_time == inicio)
    else:
        cosa = _buscar(s, Evento, q.gym_id, d.event_id, "ese evento", bloquear=True)
        mismo = (Reserva.event_id == d.event_id,)
    if not cosa.status:
        raise Falla(409, "cancelled", f"{cosa.name} está cancelado." if d.event_id else f"{cosa.name} está cancelada.")
    if momento(dia, time.fromisoformat(inicio)) <= ahora():
        raise Falla(409, "already_started", "Ya empezó.")
    ocupados = s.scalars(select(Reserva.member_id).where(*mismo, Reserva.status.in_(OCUPA))).all()
    if member_id in ocupados:
        raise Falla(409, "already_reserved", "Ya tiene un lugar reservado.")
    if len(ocupados) >= cosa.capacity:
        raise Falla(409, "full", "Ya no quedan lugares.")

    precio = cosa.price if d.event_id else 0
    r = Reserva(id=nuevo_id(), gym_id=q.gym_id, member_id=member_id, member_name=ficha["name"], class_id=d.class_id,
                event_id=d.event_id, reservation_date=dia, start_time=inicio, paid=precio, status="paying" if precio else "active")
    s.add(r)
    s.commit()  # el lugar queda apartado mientras se cobra
    if precio:
        _cobrar(s, r, cosa.name, q.name)
    return _reserva(s, r)


def _cobrar(s: Session, r: Reserva, nombre: str, por: str):
    try:
        llamar("socios", "cobrar", gym_id=r.gym_id, member_id=r.member_id, monto=r.paid, metodo="saldo",
               categoria="event", concepto=nombre, por=por, referencia=f"reserva-{r.id}")
    except SinRespuesta:
        # No se sabe si se cobró: el lugar queda apartado y se vuelve a pedir con la misma referencia,
        # que no cobra dos veces.
        return
    except Falla:
        r.status = "cancelled"
        s.commit()
        raise
    r.status = "active"
    s.commit()


def _terminar_pendientes(s: Session, gym_id: str):
    for r in s.scalars(select(Reserva).where(Reserva.gym_id == gym_id, Reserva.status == "paying",
                                             Reserva.created_at < ahora() - timedelta(seconds=20))
                       .with_for_update(skip_locked=True).limit(5)).all():
        try:
            _cobrar(s, r, s.get(Evento, r.event_id).name, r.member_name)
        except Falla:
            pass


def _cancelar(s: Session, r: Reserva):
    if r.paid:
        llamar("socios", "devolver", referencia=f"reserva-{r.id}")  # si falla, la reserva sigue y se puede reintentar
    r.status = "cancelled"
    s.commit()


@router.post("/reservations/{id}/cancel", tags=["Reservas"])
def cancelar(id: str, q: Quien = Depends(quien), s: Session = Depends(db)):
    r = _buscar(s, Reserva, q.gym_id, id, "esa reserva", bloquear=True)
    if (q.es_socio and r.member_id != q.member_id) or (not q.es_socio and q.nivel < ESTANDAR):
        raise Falla(403, "forbidden", "Tu cuenta no tiene permiso para esto.")
    if r.status != "active":
        raise Falla(409, "not_active", "Esa reserva ya no está activa.")
    if q.es_socio and _comienza(r) <= ahora():
        raise Falla(409, "already_started", "Ya empezó.")
    _cancelar(s, r)
    return _reserva(s, r)


class Asistencia(Entrada):
    attended: bool


@router.post("/reservations/{id}/attendance", tags=["Reservas"])
def asistencia(id: str, d: Asistencia, q: Quien = Depends(personal(LIMITADO)), s: Session = Depends(db)):
    r = _buscar(s, Reserva, q.gym_id, id, "esa reserva")
    if r.status not in ("active", "completed"):
        raise Falla(409, "not_active", "Esa reserva ya no está activa.")
    if r.reservation_date > hoy():
        raise Falla(409, "not_yet", "Todavía no es el día.")
    r.status = "completed" if d.attended else "active"
    s.commit()
    return _reserva(s, r)


@router.get("/classes/attendance", tags=["Clases"])
def asistencia_por_clase(q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db), days: int = Query(30, ge=1, le=366)):
    filas = s.execute(select(Clase.name, func.count(Reserva.id)).join(Reserva, Reserva.class_id == Clase.id).where(
        Clase.gym_id == q.gym_id, Reserva.status == "completed", Reserva.reservation_date >= hoy() - timedelta(days=days))
        .group_by(Clase.id, Clase.name).order_by(func.count(Reserva.id).desc())).all()
    return [{"class": nombre, "attendance": n} for nombre, n in filas]


@interna(router, "agenda", "quitar_reservas")
def quitar_reservas(gym_id: str, member_id: str) -> dict:
    with abrir("agenda") as s:
        for r in s.scalars(select(Reserva).where(Reserva.gym_id == gym_id, Reserva.member_id == member_id,
                                                 Reserva.status == "active", Reserva.reservation_date >= hoy())).all():
            r.status = "cancelled"
        s.commit()
    return {}
