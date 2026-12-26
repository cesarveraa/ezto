import hashlib
import hmac
import os
import secrets
import time
from datetime import date, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Response
from pydantic import Field, StringConstraints, model_validator
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..comun.base import abrir, ahora, dependencia, nuevo_id
from ..comun.datos import Correo, Entrada, Nombre, Telefono
from ..comun.ejemplos import CLAVE
from ..comun.errores import Falla, no_encontrado
from ..comun.interno import interna, llamar
from ..comun.seguridad import COMPLETO, NIVELES, Quien, firmar, personal, quien
from .modelos import Gym, Personal, Sesion, Usuario

router = APIRouter()
db = dependencia("cuentas")

DIAS_SESION = 30
Clave = Annotated[str, StringConstraints(min_length=8, max_length=100, strip_whitespace=False)]
Servicio = Literal["weights", "cardio", "groupClasses", "personalTraining"]


# ---------- Contraseñas y sesiones ----------

def cifrar(clave: str, sal: str | None = None) -> str:
    sal = sal or secrets.token_hex(16)
    return f"{sal}${hashlib.scrypt(clave.encode(), salt=bytes.fromhex(sal), n=2**14, r=8, p=1).hex()}"


def coincide(clave: str, guardada: str) -> bool:
    return hmac.compare_digest(cifrar(clave, guardada.split("$")[0]), guardada)


def _huella(codigo: str) -> str:
    return hashlib.sha256(codigo.encode()).hexdigest()


def _nivel(s: Session, u: Usuario) -> int:
    if u.role == "gym_owner":
        return COMPLETO
    if u.role == "gym_employee":
        return NIVELES[s.get(Personal, u.personal_id).access_level]
    return 0


def _usuario(s: Session, u: Usuario) -> dict:
    gym = s.get(Gym, u.gym_id)
    return {
        "user_id": u.id, "email": u.email, "full_name": u.full_name, "phone": u.phone, "role": u.role,
        "level": _nivel(s, u), "member_id": u.member_id, "gym_id": gym.id, "gym_name": gym.name,
    }


def _token(s: Session, u: Usuario) -> str:
    return firmar({
        "sub": u.id, "gym": u.gym_id, "role": u.role, "nivel": _nivel(s, u), "name": u.full_name,
        "member": u.member_id,
    })


def _abrir_sesion(s: Session, u: Usuario) -> dict:
    codigo = secrets.token_urlsafe(32)
    s.execute(delete(Sesion).where(Sesion.expires_at < ahora()))
    s.add(Sesion(huella=_huella(codigo), user_id=u.id, expires_at=ahora() + timedelta(days=DIAS_SESION)))
    s.commit()
    return {"token": _token(s, u), "refresh": codigo, "user": _usuario(s, u)}


# ---------- Registro ----------

class DatosGym(Entrada):
    name: Nombre
    address: Annotated[str, StringConstraints(min_length=5, max_length=200)]
    phone: Telefono
    opening_hours: Annotated[str, StringConstraints(min_length=3, max_length=120)]
    services_offered: list[Servicio] = []
    capacity: int = Field(gt=0, le=5000)
    social_media: Annotated[str, StringConstraints(max_length=300)] = ""


class DatosMiembro(Entrada):
    gym_id: str
    membership_number: Annotated[str, StringConstraints(to_upper=True, max_length=12)] = ""
    birth_date: date
    gender: Literal["female", "male", "other"] | None = None
    training_goals: list[Literal["loseWeight", "gainMuscle", "improveHealth"]] = []
    activity_preferences: list[Literal["groupClasses", "weights", "cardio", "yoga"]] = []

    @model_validator(mode="after")
    def edad(self):
        if not date(1900, 1, 1) < self.birth_date < date.today() - timedelta(days=365 * 10):
            raise ValueError("Revisa la fecha de nacimiento")
        return self


class Registro(Entrada):
    full_name: Nombre
    email: Correo
    password: Clave
    phone: Telefono
    user_type: Literal["gym_owner", "gym_member"]
    gym_info: DatosGym | None = None
    member_info: DatosMiembro | None = None

    @model_validator(mode="after")
    def completo(self):
        if self.user_type == "gym_owner" and not self.gym_info:
            raise ValueError("Faltan los datos del gimnasio")
        if self.user_type == "gym_member" and not self.member_info:
            raise ValueError("Faltan los datos del miembro")
        return self


def _correo_usado(s: Session, email: str) -> bool:
    return s.scalar(select(Usuario.id).where(Usuario.email == email)) is not None


CORREO_REPETIDO = Falla(409, "email_taken", "Ya hay una cuenta con ese correo.", {"email": "Ya hay una cuenta con ese correo"})


@router.post("/auth/register", tags=["Cuentas"], status_code=201)
def registrar(d: Registro, s: Session = Depends(db)):
    if _correo_usado(s, d.email):
        raise CORREO_REPETIDO
    u = Usuario(id=nuevo_id(), email=d.email, full_name=d.full_name, phone=d.phone,
                password_hash=cifrar(d.password), role=d.user_type)
    if d.user_type == "gym_owner":
        gym = Gym(id=nuevo_id(), **d.gym_info.model_dump())
        s.add(gym)
        s.flush()
        u.gym_id = gym.id
    else:
        m = d.member_info
        if not s.get(Gym, m.gym_id):
            raise no_encontrado("ese gimnasio")
        u.gym_id = m.gym_id
        u.member_id = llamar(
            "socios", "alta", gym_id=m.gym_id, user_id=u.id, name=d.full_name, email=d.email, phone=d.phone,
            number=m.membership_number, birth_date=m.birth_date.isoformat(), gender=m.gender,
            goals=m.training_goals, activities=m.activity_preferences,
        )["member_id"]
    s.add(u)
    try:
        s.flush()
    except IntegrityError:  # otra persona registró el mismo correo en ese instante
        s.rollback()
        if u.member_id:
            llamar("socios", "soltar", member_id=u.member_id, user_id=u.id)
        raise CORREO_REPETIDO
    return _abrir_sesion(s, u)


@router.get("/auth/gyms", tags=["Cuentas"])
def gimnasios(s: Session = Depends(db)):
    """Gimnasios entre los que elige quien se registra como miembro."""
    return [{"id": g.id, "name": g.name} for g in s.scalars(select(Gym).order_by(Gym.name))]


@router.get("/auth/examples", tags=["Cuentas"])
def cuentas_de_ejemplo():
    """Las cuentas para probar, solo cuando se arrancó con datos de ejemplo."""
    if os.environ.get("EJEMPLOS") != "1":
        return []
    return [{"email": f"{c}@example.com", "password": CLAVE, "role": rol} for c, rol in
            (("duena", "owner"), ("recepcion", "reception"), ("entrenadora", "trainer"), ("miembro", "member"))]


# ---------- Entrar y salir ----------

class Ingreso(Entrada):
    email: Correo
    password: str = Field(max_length=100)


_fallos: dict[str, list[float]] = {}
INTENTOS, VENTANA = 8, 600


@router.post("/auth/login", tags=["Cuentas"])
def entrar(d: Ingreso, s: Session = Depends(db)):
    recientes = [t for t in _fallos.get(d.email, []) if time.monotonic() - t < VENTANA]
    if len(recientes) >= INTENTOS:
        raise Falla(429, "too_many_attempts", "Demasiados intentos. Espera unos minutos.")
    u = s.scalar(select(Usuario).where(Usuario.email == d.email))
    # Se calcula igual aunque la cuenta no exista, para que la demora no lo delate.
    if not coincide(d.password, u.password_hash if u else cifrar("", "00" * 16)) or not u:
        _fallos[d.email] = recientes + [time.monotonic()]
        raise Falla(401, "bad_credentials", "El correo o la contraseña no coinciden.")
    _fallos.pop(d.email, None)
    return _abrir_sesion(s, u)


class Codigo(Entrada):
    refresh: str = Field(max_length=100)


@router.post("/auth/refresh", tags=["Cuentas"])
def renovar(d: Codigo, s: Session = Depends(db)):
    """Da un token nuevo si la sesión sigue abierta. Aquí se nota si a alguien le quitaron la cuenta."""
    sesion = s.get(Sesion, _huella(d.refresh))
    if not sesion or sesion.expires_at < ahora():
        raise Falla(401, "session_expired", "Tu sesión terminó. Vuelve a entrar.")
    u = s.get(Usuario, sesion.user_id)
    return {"token": _token(s, u), "user": _usuario(s, u)}


@router.post("/auth/logout", tags=["Cuentas"], status_code=204)
def salir(d: Codigo, s: Session = Depends(db)):
    s.execute(delete(Sesion).where(Sesion.huella == _huella(d.refresh)))
    s.commit()
    return Response(status_code=204)


class CambioPerfil(Entrada):
    full_name: Nombre
    phone: Telefono


@router.patch("/auth/me", tags=["Cuentas"])
def cambiar_perfil(d: CambioPerfil, q: Quien = Depends(quien), s: Session = Depends(db)):
    u = s.get(Usuario, q.user_id)
    if not u:
        raise no_encontrado("la cuenta")
    if u.member_id:
        llamar("socios", "perfil", gym_id=u.gym_id, member_id=u.member_id, name=d.full_name, phone=d.phone)
    u.full_name, u.phone = d.full_name, d.phone
    s.commit()
    return _usuario(s, u)


class CambioClave(Entrada):
    current: str = Field(max_length=100)
    new: Clave


@router.post("/auth/password", tags=["Cuentas"])
def cambiar_clave(d: CambioClave, q: Quien = Depends(quien), s: Session = Depends(db)):
    u = s.get(Usuario, q.user_id)
    if not u:
        raise no_encontrado("la cuenta")
    if not coincide(d.current, u.password_hash):
        raise Falla(422, "bad_password", "La contraseña actual no coincide.", {"current": "No coincide"})
    u.password_hash = cifrar(d.new)
    s.execute(delete(Sesion).where(Sesion.user_id == u.id))  # cierra las sesiones de otros equipos
    return _abrir_sesion(s, u)


# ---------- Gimnasio ----------

def _gym(g: Gym) -> dict:
    return {c: getattr(g, c) for c in
            ("id", "name", "address", "phone", "opening_hours", "services_offered", "capacity", "social_media")}


@router.get("/gym", tags=["Gimnasio"])
def ver_gimnasio(q: Quien = Depends(quien), s: Session = Depends(db)):
    return _gym(s.get(Gym, q.gym_id))


@router.put("/gym", tags=["Gimnasio"])
def cambiar_gimnasio(d: DatosGym, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    g = s.get(Gym, q.gym_id)
    for campo, valor in d.model_dump().items():
        setattr(g, campo, valor)
    s.commit()
    return _gym(g)


# ---------- Personal ----------

class DatosPersonal(Entrada):
    name: Nombre
    role: Literal["trainer", "receptionist", "manager", "maintenance"]
    schedule: Annotated[str, StringConstraints(min_length=5, max_length=100)]
    access_level: Literal["full", "standard", "limited"]
    email: Correo | None = None
    password: Clave | None = None


def _personal(s: Session, p: Personal) -> dict:
    u = s.scalar(select(Usuario).where(Usuario.personal_id == p.id))
    return {"id": p.id, "name": p.name, "role": p.role, "schedule": p.schedule,
            "access_level": p.access_level, "email": u.email if u else None}


def _buscar_personal(s: Session, q: Quien, id: str) -> Personal:
    p = s.get(Personal, id)
    if not p or p.gym_id != q.gym_id:
        raise no_encontrado("esa persona")
    return p


def _solo_duenio(q: Quien, nivel: str):
    """Quien no es dueño no puede dar ni quitar el acceso completo."""
    if nivel == "full" and q.role != "gym_owner":
        raise Falla(403, "forbidden", "Solo el dueño maneja las cuentas con acceso completo.")


def _cuenta_personal(s: Session, p: Personal, d: DatosPersonal):
    u = s.scalar(select(Usuario).where(Usuario.personal_id == p.id))
    if not d.email:
        if u:
            s.delete(u)
        return
    if (not u or u.email != d.email) and _correo_usado(s, d.email):
        raise CORREO_REPETIDO
    if not u:
        if not d.password:
            raise Falla(422, "invalid_data", "Hay datos que revisar.", {"password": "Pon una contraseña para la cuenta"})
        u = Usuario(gym_id=p.gym_id, role="gym_employee", personal_id=p.id, password_hash="")
        s.add(u)
    u.email, u.full_name = d.email, p.name
    if d.password:
        u.password_hash = cifrar(d.password)
        if u.id:
            s.execute(delete(Sesion).where(Sesion.user_id == u.id))


@router.get("/personal", tags=["Personal"])
def listar_personal(q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    return [_personal(s, p) for p in s.scalars(select(Personal).where(Personal.gym_id == q.gym_id).order_by(Personal.name))]


@router.post("/personal/create", tags=["Personal"], status_code=201)
def crear_personal(d: DatosPersonal, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    _solo_duenio(q, d.access_level)
    p = Personal(id=nuevo_id(), gym_id=q.gym_id, **d.model_dump(include={"name", "role", "schedule", "access_level"}))
    s.add(p)
    s.flush()
    _cuenta_personal(s, p, d)
    s.commit()
    return _personal(s, p)


@router.patch("/personal/update/{id}", tags=["Personal"])
def cambiar_personal(id: str, d: DatosPersonal, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = _buscar_personal(s, q, id)
    _solo_duenio(q, p.access_level)
    _solo_duenio(q, d.access_level)
    for campo in ("name", "role", "schedule", "access_level"):
        setattr(p, campo, getattr(d, campo))
    _cuenta_personal(s, p, d)
    s.commit()
    return _personal(s, p)


@router.delete("/personal/delete/{id}", tags=["Personal"], status_code=204)
def quitar_personal(id: str, q: Quien = Depends(personal(COMPLETO)), s: Session = Depends(db)):
    p = _buscar_personal(s, q, id)
    _solo_duenio(q, p.access_level)
    s.execute(delete(Usuario).where(Usuario.personal_id == p.id))
    s.delete(p)
    s.commit()
    return Response(status_code=204)


# ---------- Lo que piden los otros servicios ----------

@interna(router, "cuentas", "quitar_cuenta")
def quitar_cuenta(gym_id: str, member_id: str) -> dict:
    """Al eliminar a un miembro también se cierra su cuenta."""
    with abrir("cuentas") as s:
        s.execute(delete(Usuario).where(Usuario.gym_id == gym_id, Usuario.member_id == member_id))
        s.commit()
    return {}
