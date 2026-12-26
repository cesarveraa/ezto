"""Llamadas entre servicios.

Cada servicio publica funciones con `@interna(router, "nombre")` y los demás las piden con
`llamar("servicio", "nombre", ...)`. Si los dos corren en el mismo proceso se llama directo; si no,
va por HTTP con un token de servicio que dura un minuto. La puerta de entrada nunca publica `/interno`.
"""

import os
from typing import Callable

import httpx
from fastapi import APIRouter, Body, Header

from .errores import Falla
from .seguridad import firmar, leer

_locales: dict[tuple[str, str], Callable[..., dict]] = {}


def _exigir_servicio(authorization: str):
    if leer(authorization.removeprefix("Bearer ")).get("role") != "servicio":
        raise Falla(403, "forbidden", "Ruta interna.")


def interna(router: APIRouter, servicio: str, nombre: str):
    def registrar(funcion):
        _locales[servicio, nombre] = funcion

        @router.post(f"/interno/{nombre}", include_in_schema=False, name=f"interno_{nombre}")
        def ruta(datos: dict = Body(...), authorization: str = Header(default="")):
            _exigir_servicio(authorization)
            return funcion(**datos)

        return funcion

    return registrar


def en_este_proceso(servicio: str) -> bool:
    actual = os.environ.get("SERVICIO", "todos")
    return actual == "todos" or actual == servicio


class SinRespuesta(Falla):
    """El otro servicio no contestó: no se sabe si llegó a hacer lo que se le pidió."""

    def __init__(self, servicio: str):
        super().__init__(503, "service_unavailable", f"El servicio de {servicio} no responde. Prueba otra vez.")


def llamar(servicio: str, nombre: str, **datos) -> dict:
    if en_este_proceso(servicio):
        return _locales[servicio, nombre](**datos)
    base = os.environ.get("URL_SERVICIOS", "http://{servicio}:8000").replace("{servicio}", servicio)
    try:
        r = httpx.post(
            f"{base}/interno/{nombre}",
            json=datos,
            headers={"Authorization": f"Bearer {firmar({'role': 'servicio'}, 1)}"},
            timeout=5,
        )
    except httpx.HTTPError:
        raise SinRespuesta(servicio)
    if r.status_code >= 500:
        raise SinRespuesta(servicio)
    cuerpo = r.json()
    if r.status_code >= 400:
        raise Falla(r.status_code, cuerpo["code"], cuerpo["detail"], cuerpo.get("fields"))
    return cuerpo
