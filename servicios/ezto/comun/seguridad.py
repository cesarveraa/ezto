"""Tokens firmados y permisos.

El servicio de cuentas emite el token; los demás solo comprueban la firma. El secreto se lee de
EZTO_SECRETO o, si no existe, de un archivo que se crea solo la primera vez y que los servicios comparten.
"""

import os
import secrets
import time
from dataclasses import dataclass
from functools import lru_cache

import jwt
from fastapi import Depends, Header

from .base import carpeta_datos
from .errores import Falla

MINUTOS_TOKEN = 30

SOCIO, LIMITADO, ESTANDAR, COMPLETO = 0, 1, 2, 3
NIVELES = {"limited": LIMITADO, "standard": ESTANDAR, "full": COMPLETO}


@dataclass(frozen=True)
class Quien:
    """Quién hace el pedido, según su token."""

    user_id: str
    gym_id: str
    role: str
    nivel: int
    name: str
    member_id: str | None = None

    @property
    def es_socio(self) -> bool:
        return self.role == "gym_member"


@lru_cache
def secreto() -> str:
    if valor := os.environ.get("EZTO_SECRETO"):
        return valor
    archivo = carpeta_datos() / "secreto"
    try:
        # O_EXCL: si dos servicios arrancan a la vez, solo uno crea el archivo.
        fd = os.open(archivo, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(secrets.token_hex(32))
    except FileExistsError:
        pass
    for _ in range(50):
        if len(texto := archivo.read_text()) == 64:
            return texto
        time.sleep(0.05)
    raise RuntimeError("No se pudo leer el secreto compartido")


def firmar(datos: dict, minutos: int = MINUTOS_TOKEN) -> str:
    return jwt.encode(datos | {"exp": int(time.time()) + minutos * 60}, secreto(), algorithm="HS256")


def leer(token: str) -> dict:
    try:
        return jwt.decode(token, secreto(), algorithms=["HS256"], options={"require": ["exp"]})
    except jwt.PyJWTError:
        raise Falla(401, "session_expired", "Tu sesión terminó. Vuelve a entrar.")


def quien(authorization: str = Header(default="")) -> Quien:
    tipo, _, token = authorization.partition(" ")
    if tipo.lower() != "bearer" or not token:
        raise Falla(401, "not_signed_in", "Inicia sesión para continuar.")
    d = leer(token)
    if d.get("role") not in ("gym_owner", "gym_employee", "gym_member"):
        raise Falla(401, "session_expired", "Tu sesión terminó. Vuelve a entrar.")
    return Quien(d["sub"], d["gym"], d["role"], d["nivel"], d["name"], d.get("member"))


def personal(nivel: int):
    """Dependencia: exige una cuenta del personal con al menos ese nivel de acceso."""

    def comprobar(q: Quien = Depends(quien)) -> Quien:
        if q.nivel < nivel:
            raise Falla(403, "forbidden", "Tu cuenta no tiene permiso para esto.")
        return q

    return comprobar


def socio(q: Quien = Depends(quien)) -> Quien:
    """Dependencia: exige la cuenta de un miembro."""
    if not q.es_socio or not q.member_id:
        raise Falla(403, "forbidden", "Esta parte es solo para miembros.")
    return q
