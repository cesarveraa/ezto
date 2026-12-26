"""Arma la aplicación.

SERVICIO=cuentas|socios|agenda|tienda levanta uno solo, como en Docker.
SERVICIO=todos (por defecto) levanta los cuatro en un mismo proceso, cómodo para desarrollar.
"""

import importlib
import os

from fastapi import FastAPI

from .comun import errores
from .comun.base import abrir, motor

SERVICIOS = ("cuentas", "socios", "agenda", "tienda")


def crear_app() -> FastAPI:
    cual = os.environ.get("SERVICIO", "todos")
    activos = SERVICIOS if cual == "todos" else (cual,)
    app = FastAPI(title=f"EzTo · {cual}", docs_url=f"/docs/{cual}", openapi_url=f"/docs/{cual}/openapi.json")
    errores.instalar(app)

    for nombre in activos:
        modelos = importlib.import_module(f".{nombre}.modelos", __package__)
        rutas = importlib.import_module(f".{nombre}.rutas", __package__)
        modelos.Base.metadata.create_all(motor(nombre))
        app.include_router(rutas.router)
        if os.environ.get("EJEMPLOS") == "1":
            ejemplos = importlib.import_module(f".{nombre}.ejemplos", __package__)
            with abrir(nombre) as s:
                ejemplos.cargar(s)

    @app.get("/salud", include_in_schema=False)
    def salud():
        for nombre in activos:
            with motor(nombre).connect():
                pass
        return {"servicios": activos}

    return app
