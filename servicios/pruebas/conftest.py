"""Las mismas pruebas sirven para tres montajes:

- sin nada: los cuatro servicios en este proceso, con SQLite;
- BASE_DATOS=postgresql+psycopg://...: igual, con PostgreSQL;
- EZTO_URL=http://localhost:8080/api: contra los servicios ya levantados, hablando por HTTP.
"""

import itertools
import os
import uuid
from datetime import datetime, timedelta

import httpx
import pytest

URL = os.environ.get("EZTO_URL")
_n = itertools.count(1)


@pytest.fixture(scope="session")
def http(tmp_path_factory):
    if URL:
        with httpx.Client(base_url=URL, timeout=20) as c:
            yield c
        return
    os.environ["CARPETA_DATOS"] = str(tmp_path_factory.mktemp("datos"))
    from fastapi.testclient import TestClient

    from ezto.servicio import crear_app
    with TestClient(crear_app()) as c:
        yield c


class Cuenta:
    def __init__(self, http, sesion):
        self.http, self.sesion, self.user = http, sesion, sesion["user"]

    def pedir(self, metodo, ruta, **datos):
        cuerpo = {"json": datos["json"]} if "json" in datos else {}
        return self.http.request(metodo, ruta, headers={"Authorization": f"Bearer {self.sesion['token']}"}, **cuerpo)

    def ok(self, metodo, ruta, json=None, **resto):
        datos = json if json is not None else resto
        r = self.pedir(metodo, ruta, **({"json": datos} if datos or metodo != "GET" else {}))
        assert r.status_code < 300, f"{metodo} {ruta}: {r.status_code} {r.text}"
        return r.json() if r.content else None

    def falla(self, estado, code, metodo, ruta, json=None, **resto):
        r = self.pedir(metodo, ruta, json=json if json is not None else resto)
        assert (r.status_code, r.json()["code"]) == (estado, code), r.text
        return r.json()


def correo(nombre="x"):
    return f"{nombre}-{uuid.uuid4().hex[:10]}@example.com"


def tarjeta():
    return f"04{uuid.uuid4().hex[:12]}".upper()


@pytest.fixture
def registrar(http):
    def hacer(tipo, email=None, **info):
        clave = "gym_info" if tipo == "gym_owner" else "member_info"
        r = http.post("/auth/register", json={
            "full_name": info.pop("nombre", "Persona de Prueba"), "email": email or correo(), "password": "clave-larga",
            "phone": "70000000", "user_type": tipo, clave: info})
        return Cuenta(http, r.json()) if r.status_code == 201 else r
    return hacer


@pytest.fixture
def duena(registrar):
    """Un gimnasio nuevo para cada prueba: así ninguna depende de otra."""
    return registrar("gym_owner", nombre="Dueña de Prueba", name=f"Gimnasio {next(_n)}", address="Calle Falsa 123", phone="70000000",
                     opening_hours="6 a 22", services_offered=["weights"], capacity=50)


@pytest.fixture
def gym(duena):
    """Un gimnasio con un plan mensual de 200 Bs y lo que más se repite para armar cada caso."""

    class Gym:
        plan = duena.ok("POST", "/plans/create", name="Mensual", description="Un mes de prueba", capacity=50,
                        duration_months=1, price=200, services_offered=["Pesas"])

        def miembro(self, saldo=0, plan=False, **datos):
            m = duena.ok("POST", "/members/create", {"name": "Miembro de Prueba", "email": correo("m")} | datos)
            if saldo:
                duena.ok("POST", "/payments/topup", member_id=m["id"], amount=saldo, method="efectivo")
            if plan:
                self.vender(m, method="efectivo")
            return m

        def vender(self, m, **datos):
            return duena.ok("POST", "/memberships/create", {"member_id": m["id"], "plan_id": self.plan["id"], "method": "saldo"} | datos)

        def saldo(self, m):
            return next(x for x in duena.ok("GET", "/members") if x["id"] == m["id"])["balance"]

        def empleado(self, nivel):
            email = correo(nivel)
            duena.ok("POST", "/personal/create", name=f"Personal {nivel}", role="receptionist", schedule="Lunes a viernes",
                     access_level=nivel, email=email, password="clave-larga")
            return Cuenta(duena.http, duena.http.post("/auth/login", json={"email": email, "password": "clave-larga"}).json())

        def cuenta_de(self, registrar, **datos):
            return registrar("gym_member", gym_id=duena.user["gym_id"], birth_date="2000-01-01", **datos)

        def producto(self, stock=10, venta=20.0):
            p = duena.ok("POST", "/suppliers/create", name="Proveedor", contact_email="p@example.com", phone="70000000", address="Calle 1")
            return duena.ok("POST", "/products/create", name="Producto", sku=uuid.uuid4().hex[:10], category="otros",
                            purchase_price=10, sale_price=venta, supplier_id=p["id"], current_stock=stock)

    return Gym()


@pytest.fixture
def adelantar(monkeypatch):
    """Mueve el reloj del servidor. Solo sirve cuando el servidor corre en este mismo proceso."""
    if URL:
        pytest.skip("no se puede mover el reloj de otro proceso")
    from ezto.comun import base

    def mover(**cuanto):
        class Reloj(datetime):
            @classmethod
            def now(cls, tz=None):
                return datetime.now(tz) + timedelta(**cuanto)
        monkeypatch.setattr(base, "datetime", Reloj)
    return mover
