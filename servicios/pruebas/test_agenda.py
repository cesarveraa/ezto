from datetime import datetime, time, timedelta, timezone

import pytest
from test_socios import a_la_vez, hoy

DIAS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


@pytest.fixture
def clase(duena):
    maniana = hoy() + timedelta(days=1)

    class Clase:
        dia = maniana.isoformat()
        datos = dict(name="Yoga", description="Una clase de prueba", instructor="Instructora", capacity=2,
                     sessions=[{"day": DIAS[maniana.weekday()], "start_time": "07:00:00", "end_time": "08:00"}])
        id = duena.ok("POST", "/classes/create", datos)["id"]

        def pedido(self, m=None, **otros):
            return {"class_id": self.id, "reservation_date": self.dia, "start_time": "07:00"} | ({"member_id": m["id"]} if m else {}) | otros

    return Clase()


def test_reservar_y_cancelar(gym, duena, clase, registrar):
    c = gym.cuenta_de(registrar)
    c.falla(409, "no_membership", "POST", "/reservations/create", clase.pedido())
    duena.ok("POST", "/memberships/create", member_id=c.user["member_id"], plan_id=gym.plan["id"], method="efectivo")
    r = c.ok("POST", "/reservations/create", clase.pedido())
    c.falla(409, "already_reserved", "POST", "/reservations/create", clase.pedido())
    lugar = next(x for x in c.ok("GET", "/schedule") if x["class_id"] == clase.id)
    assert lugar["taken"] == 1 and lugar["reservation_id"] == r["id"]
    c.ok("POST", f"/reservations/{r['id']}/cancel")
    c.falla(409, "not_active", "POST", f"/reservations/{r['id']}/cancel")
    c.ok("POST", "/reservations/create", clase.pedido())


def test_el_ultimo_lugar_es_de_uno_solo(gym, duena, clase):
    ms = iter([gym.miembro(plan=True) for _ in range(6)])
    estados = a_la_vez(6, lambda: duena.pedir("POST", "/reservations/create", json=clase.pedido(next(ms))).status_code)
    assert sorted(estados) == [201, 201, 409, 409, 409, 409]


def test_fechas_que_no_van(gym, duena, clase):
    m = gym.miembro(plan=True)
    lejos = (hoy() + timedelta(days=22)).isoformat()
    ayer = (hoy() - timedelta(days=6)).isoformat()
    duena.falla(409, "no_session", "POST", "/reservations/create", clase.pedido(m, start_time="09:00"))
    duena.falla(409, "too_early", "POST", "/reservations/create", clase.pedido(m, reservation_date=lejos))
    assert duena.pedir("POST", "/reservations/create", json=clase.pedido(m, reservation_date=ayer)).status_code == 409


def test_cambiar_el_horario_cancela_las_reservas(gym, duena, clase):
    m = gym.miembro(plan=True)
    duena.ok("POST", "/reservations/create", clase.pedido(m))
    duena.falla(409, "has_reservations", "DELETE", f"/classes/delete/{clase.id}")
    sesion = clase.datos["sessions"][0] | {"start_time": "10:00", "end_time": "11:00"}
    assert duena.ok("PATCH", f"/classes/update/{clase.id}", clase.datos | {"sessions": [sesion]})["cancelled_reservations"] == 1


def test_asistencia(gym, duena, clase, adelantar):
    r = duena.ok("POST", "/reservations/create", clase.pedido(gym.miembro(plan=True)))
    duena.falla(409, "not_yet", "POST", f"/reservations/{r['id']}/attendance", attended=True)
    adelantar(days=1)
    gym.empleado("limited").ok("POST", f"/reservations/{r['id']}/attendance", attended=True)
    assert duena.ok("GET", "/classes/attendance") == [{"class": "Yoga", "attendance": 1}]


def evento(duena, **datos):
    dia = (hoy() + timedelta(days=3)).isoformat()
    base = dict(name="Competencia", description="Un evento de prueba", organizer="Organizadora", start_time=f"{dia}T09:00:00",
                end_time=f"{dia}T12:00:00", capacity=5, price=30)
    return duena.ok("POST", "/events/create", base | datos), base | datos


def test_evento_de_pago(gym, duena):
    e, datos = evento(duena)
    # Sin zona, la hora es la de La Paz: las 9:00 son las 13:00 en UTC.
    assert datetime.fromisoformat(e["start_time"]) == datetime.combine(hoy() + timedelta(days=3), time(13), timezone.utc)
    pobre, m = gym.miembro(saldo=10), gym.miembro(saldo=100)
    duena.falla(409, "insufficient_balance", "POST", "/reservations/create", member_id=pobre["id"], event_id=e["id"])
    r = duena.ok("POST", "/reservations/create", member_id=m["id"], event_id=e["id"])
    assert r["status"] == "active" and gym.saldo(m) == 70 and duena.ok("GET", "/events")[0]["taken"] == 1
    duena.falla(409, "has_reservations", "PATCH", f"/events/update/{e['id']}", datos | {"price": 50})
    duena.falla(409, "has_reservations", "DELETE", f"/events/delete/{e['id']}")
    duena.ok("PATCH", f"/events/update/{e['id']}", datos | {"status": False})
    assert gym.saldo(m) == 100 and duena.ok("GET", "/dashboard")["revenue"] == 0


def test_eliminar_miembro_libera_sus_lugares(gym, duena, clase):
    m = gym.miembro(plan=True)
    duena.ok("POST", "/reservations/create", clase.pedido(m))
    duena.ok("DELETE", f"/members/delete/{m['id']}")
    assert next(x for x in duena.ok("GET", "/schedule") if x["class_id"] == clase.id)["taken"] == 0
