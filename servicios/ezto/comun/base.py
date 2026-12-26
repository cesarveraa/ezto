"""Conexión a la base de datos de cada servicio.

Cada servicio tiene su propia base. Con `BASE_DATOS=postgresql+psycopg://.../{servicio}`
se usa PostgreSQL; sin esa variable, un archivo SQLite por servicio en la carpeta `datos`.
"""

import os
import uuid
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import DateTime, create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.types import TypeDecorator

_motores: dict = {}


class Instante(TypeDecorator):
    """Fecha y hora guardada siempre en UTC, igual en PostgreSQL y en SQLite."""

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, valor, dialecto):
        return valor.astimezone(timezone.utc).replace(tzinfo=None) if valor else None

    def process_result_value(self, valor, dialecto):
        return valor.replace(tzinfo=timezone.utc) if valor else None


def nuevo_id() -> str:
    return uuid.uuid4().hex


def ahora() -> datetime:
    return datetime.now(timezone.utc)


def carpeta_datos() -> Path:
    carpeta = Path(os.environ.get("CARPETA_DATOS", "datos"))
    carpeta.mkdir(parents=True, exist_ok=True)
    return carpeta


def _preparar_sqlite(con, _):
    con.isolation_level = None  # las transacciones las abre SQLAlchemy, para que sirvan los puntos de guardado
    con.execute("PRAGMA foreign_keys=ON")


def motor(servicio: str):
    if servicio not in _motores:
        plantilla = os.environ.get("BASE_DATOS")
        if plantilla:
            _motores[servicio] = create_engine(plantilla.replace("{servicio}", servicio), pool_pre_ping=True)
        else:
            m = create_engine(f"sqlite:///{carpeta_datos() / servicio}.db", connect_args={"check_same_thread": False})
            event.listen(m, "connect", _preparar_sqlite)
            event.listen(m, "begin", lambda con: con.exec_driver_sql("BEGIN IMMEDIATE"))
            _motores[servicio] = m
    return _motores[servicio]


def abrir(servicio: str) -> Session:
    return sessionmaker(motor(servicio), expire_on_commit=False)()


def dependencia(servicio: str):
    """Devuelve la dependencia de FastAPI que entrega una sesión y la cierra al terminar."""

    def sesion():
        s = abrir(servicio)
        try:
            yield s
        finally:
            s.close()

    return sesion


def olvidar_motores():
    for m in _motores.values():
        m.dispose()
    _motores.clear()
