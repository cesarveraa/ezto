import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

import pytest
from conftest import correo, tarjeta


def hoy():
    return datetime.now(timezone(timedelta(hours=-4))).date()


def a_la_vez(n, funcion):
    with ThreadPoolExecutor(n) as hilos:
        return list(hilos.map(lambda _: funcion(), range(n)))


@pytest.mark.parametrize("dia, meses, esperado", [
    (date(2027, 1, 31), 1, date(2027, 2, 28)), (date(2028, 1, 31), 1, date(2028, 2, 29)),
    (date(2026, 11, 15), 3, date(2027, 2, 15)), (date(2026, 12, 1), 12, date(2027, 12, 1)), (date(2026, 1, 5), -1, date(2025, 12, 5)),
])
def test_sumar_meses(dia, meses, esperado):
    from ezto.comun.datos import mas_meses
    assert mas_meses(dia, meses) == esperado


# ---------- Membresías y saldo ----------

def test_pagar_con_saldo(gym, duena):
    m = gym.miembro(saldo=250)
    v = gym.vender(m)
    assert v["balance"] == 50 and v["membership"]["status"] == "active" and v["membership"]["start_date"] == hoy().isoformat()
    r = duena.falla(409, "insufficient_balance", "POST", "/memberships/create", member_id=m["id"], plan_id=gym.plan["id"], method="saldo")
    assert "saldo" in r["detail"].lower() and gym.saldo(m) == 50


def test_renovar_antes_no_pierde_dias(gym):
    m = gym.miembro(saldo=400)
    a, b = gym.vender(m)["membership"], gym.vender(m)["membership"]
    assert date.fromisoformat(b["start_date"]) == date.fromisoformat(a["end_date"]) + timedelta(days=1)


def test_el_mismo_saldo_no_se_gasta_dos_veces(gym, duena):
    m = gym.miembro(saldo=300)
    estados = a_la_vez(6, lambda: duena.pedir("POST", "/memberships/create", json={
        "member_id": m["id"], "plan_id": gym.plan["id"], "method": "saldo"}).status_code)
    assert sorted(estados) == [201] + [409] * 5 and gym.saldo(m) == 100


def test_cupo_del_plan(gym, duena):
    plan = duena.ok("POST", "/plans/create", name="Con cupo", description="Solo para dos personas", capacity=2, duration_months=1,
                    price=100, services_offered=["Pesas"])
    ms = [gym.miembro() for _ in range(5)]
    pedidos = iter(ms)
    estados = a_la_vez(5, lambda: duena.pedir("POST", "/memberships/create", json={
        "member_id": next(pedidos)["id"], "plan_id": plan["id"], "method": "efectivo"}).status_code)
    assert sorted(estados) == [201, 201, 409, 409, 409]
    duena.falla(409, "plan_in_use", "DELETE", f"/plans/delete/{plan['id']}")


def test_pagar_despues(gym, duena, registrar):
    c = gym.cuenta_de(registrar)
    c.falla(422, "invalid_data", "POST", "/memberships/create", plan_id=gym.plan["id"], method="efectivo")
    v = c.ok("POST", "/memberships/create", plan_id=gym.plan["id"], method="efectivo", pay_later=True)
    assert v["payment"]["status"] == "pending" and not c.ok("GET", "/members/me")["active"]
    c.falla(409, "already_pending", "POST", "/memberships/create", plan_id=gym.plan["id"], method="efectivo", pay_later=True)
    c.falla(403, "forbidden", "POST", f"/payments/{v['payment']['id']}/confirm", method="efectivo")
    assert duena.ok("GET", "/dashboard")["pending_payments"] == 1
    duena.ok("POST", f"/payments/{v['payment']['id']}/confirm", method="qr")
    ficha = c.ok("GET", "/members/me")
    assert ficha["active"] and ficha["pending_plan"] is None and duena.ok("GET", "/dashboard")["revenue"] == 200
    duena.falla(409, "not_pending", "POST", f"/payments/{v['payment']['id']}/confirm", method="qr")


def test_un_miembro_solo_actua_por_si_mismo(gym, registrar):
    otro, c = gym.miembro(saldo=500), gym.cuenta_de(registrar)
    c.falla(409, "insufficient_balance", "POST", "/memberships/create", member_id=otro["id"], plan_id=gym.plan["id"], method="saldo")
    assert gym.saldo(otro) == 500
    c.falla(403, "forbidden", "GET", f"/memberships/member/{otro['id']}")
    assert c.ok("GET", f"/payments?member_id={otro['id']}")["total"] == 0


def test_devolver(gym, duena):
    m = gym.miembro(saldo=200)
    pago = gym.vender(m)["payment"]
    duena.ok("POST", f"/payments/{pago['id']}/refund")
    duena.ok("POST", f"/payments/{pago['id']}/refund")  # repetirlo no devuelve dos veces
    assert gym.saldo(m) == 200 and duena.ok("GET", "/dashboard")["revenue"] == 0
    assert duena.ok("POST", "/nfc/access", member_id=m["id"])["reason"] == "no_membership"
    duena.falla(409, "has_balance", "DELETE", f"/members/delete/{m['id']}")
    duena.falla(409, "insufficient_balance", "POST", "/payments/withdraw", member_id=m["id"], amount=200.5, method="efectivo")
    duena.ok("POST", "/payments/withdraw", member_id=m["id"], amount=200, method="efectivo")
    duena.ok("DELETE", f"/members/delete/{m['id']}")


# ---------- Promociones ----------

def promo(duena, **datos):
    return duena.ok("POST", "/promotions/create", dict(
        name="Promo", description="Una promoción de prueba", start_date=hoy().isoformat(), end_date=hoy().isoformat(),
        discount_type="percentage", discount_value=10, applicable_to="all_users", auto_apply=True) | datos)


def cotizar(duena, gym, m, codigo=""):
    return duena.ok("POST", "/memberships/quote", member_id=m["id"], plan_id=gym.plan["id"], promo_code=codigo)


def test_se_elige_la_promocion_que_mas_conviene(gym, duena):
    m = gym.miembro()
    assert cotizar(duena, gym, m)["price"] == 200
    promo(duena)
    promo(duena, name="Menos 30 Bs", discount_type="fixed", discount_value=30)
    assert cotizar(duena, gym, m)["price"] == 170
    promo(duena, name="Mes gratis", discount_type="free_month", discount_value=1)
    c = cotizar(duena, gym, m)
    assert (c["price"], c["months"], c["promotion"]) == (200, 2, "Mes gratis")
    v = gym.vender(m, method="efectivo")["membership"]
    assert (date.fromisoformat(v["end_date"]) - hoy()).days > 55


def test_codigos_y_a_quien_se_aplica(gym, duena):
    m = gym.miembro()
    promo(duena, name="Nuevos", applicable_to="new_users", discount_value=50)
    promo(duena, name="Código", auto_apply=False, promo_code="ahorra", discount_value=25)
    promo(duena, name="Vencida", auto_apply=False, promo_code="VIEJA", start_date="2020-01-01", end_date="2020-02-01")
    assert cotizar(duena, gym, m)["price"] == 100 and cotizar(duena, gym, m, "AHORRA")["price"] == 150
    gym.vender(m, method="efectivo")
    assert cotizar(duena, gym, m)["price"] == 200  # ya no es nuevo
    for codigo in ("VIEJA", "NOEXISTE"):
        duena.falla(422, "bad_promo_code", "POST", "/memberships/quote", member_id=m["id"], plan_id=gym.plan["id"], promo_code=codigo)
    duena.falla(409, "code_taken", "POST", "/promotions/create", name="Repetida", description="Con el mismo código", start_date="2026-01-01",
                end_date="2026-02-01", discount_type="fixed", discount_value=5, applicable_to="all_users", auto_apply=False, promo_code="AHORRA")


def test_promocion_de_todo_el_precio(gym, duena):
    promo(duena, discount_value=100)
    assert gym.vender(gym.miembro())["payment"]["amount"] == 0


# ---------- Tarjetas y acceso ----------

def test_vincular_tarjeta(gym, duena):
    portero, m, otro, nfc = gym.empleado("limited"), gym.miembro(plan=True), gym.miembro(), tarjeta()
    codigo = duena.ok("POST", "/nfc/pairing-code", member_id=m["id"])["pairing_code"]
    con_puntos = ":".join(nfc[i:i + 2] for i in range(0, 14, 2)).lower()
    assert portero.ok("POST", "/nfc/link", pairing_code=codigo.lower(), nfc_id=con_puntos)["name"] == m["name"]
    portero.falla(404, "bad_pairing_code", "POST", "/nfc/link", pairing_code=codigo, nfc_id=nfc)
    segundo = duena.ok("POST", "/nfc/pairing-code", member_id=otro["id"])["pairing_code"]
    portero.falla(409, "card_taken", "POST", "/nfc/link", pairing_code=segundo, nfc_id=nfc)
    assert portero.ok("POST", "/nfc/access", nfc_id=nfc)["kind"] == "entry"


def test_el_codigo_vence(gym, duena, adelantar):
    codigo = duena.ok("POST", "/nfc/pairing-code", member_id=gym.miembro()["id"])["pairing_code"]
    adelantar(minutes=6)
    duena.falla(404, "bad_pairing_code", "POST", "/nfc/link", pairing_code=codigo, nfc_id=tarjeta())


def test_entrar_y_salir(gym, duena):
    nfc = tarjeta()
    gym.miembro(plan=True, nfc_id=nfc)
    pasar = lambda: duena.ok("POST", "/nfc/access", nfc_id=nfc)
    assert pasar()["kind"] == "entry" and duena.ok("GET", "/dashboard")["inside"] == 1
    assert pasar()["repeated"] and duena.ok("GET", "/dashboard")["inside"] == 1  # tarjeta apoyada en el lector
    time.sleep(5.1)
    salida = pasar()
    assert (salida["kind"], salida["minutes"]) == ("exit", 0) and duena.ok("GET", "/dashboard")["inside"] == 0
    assert [a["kind"] for a in duena.ok("GET", "/nfc/access/logs")] == ["exit", "entry"]


def test_dos_lectores_a_la_vez(gym, duena):
    nfc = tarjeta()
    gym.miembro(plan=True, nfc_id=nfc)
    a_la_vez(5, lambda: duena.ok("POST", "/nfc/access", nfc_id=nfc))
    assert duena.ok("GET", "/dashboard")["today_visits"] == 1


def test_a_quien_no_se_deja_entrar(gym, duena):
    nfc = tarjeta()
    assert duena.ok("POST", "/nfc/access", nfc_id=nfc)["reason"] == "unknown_card"
    m = gym.miembro(nfc_id=nfc)
    assert duena.ok("POST", "/nfc/access", nfc_id=nfc)["reason"] == "no_membership"
    gym.vender(m, method="efectivo")
    duena.ok("PATCH", f"/members/update/{m['id']}", name=m["name"], email=m["email"], nfc_id=nfc, status="suspendido")
    assert duena.ok("POST", "/nfc/access", nfc_id=nfc)["reason"] == "suspended"
    alertas = duena.ok("GET", "/nfc/access/alerts")
    assert [a["type"] for a in alertas] == ["suspended", "no_membership", "unknown_card"]
    duena.ok("POST", f"/nfc/access/alerts/{alertas[0]['id']}/resolve")
    assert duena.ok("GET", "/dashboard")["open_alerts"] == 2


def test_vencida_y_renovacion_sola(gym, duena, adelantar):
    con, sin = gym.miembro(saldo=250, plan=True), gym.miembro(plan=True)
    u = duena.ok("GET", f"/memberships/member/{con['id']}")[0]
    duena.ok("PATCH", f"/memberships/update/{u['id']}", auto_renew=True)
    adelantar(days=40)
    assert duena.ok("GET", f"/memberships/member/{con['id']}")[0]["status"] == "expired"
    assert duena.ok("POST", "/nfc/access", member_id=sin["id"])["reason"] == "expired"
    assert gym.saldo(con) == 250  # vencer no cobra nada: se cobra al volver
    assert duena.ok("POST", "/nfc/access", member_id=con["id"])["access_granted"] and gym.saldo(con) == 50
    adelantar(days=80)
    assert duena.ok("POST", "/nfc/access", member_id=con["id"])["reason"] == "expired" and gym.saldo(con) == 50


def test_se_fue_sin_marcar_la_salida(gym, duena, adelantar):
    m = gym.miembro(plan=True)
    duena.ok("POST", "/nfc/access", member_id=m["id"])
    adelantar(hours=20)
    assert duena.ok("GET", "/dashboard")["inside"] == 0
    assert duena.ok("POST", "/nfc/access", member_id=m["id"])["kind"] == "entry"


# ---------- Miembros y reportes ----------

def test_correos_y_tarjetas_no_se_repiten(gym, duena):
    nfc = tarjeta()
    m = gym.miembro(nfc_id=nfc)
    duena.falla(409, "email_taken", "POST", "/members/create", name="Repetido", email=m["email"])
    duena.falla(409, "card_taken", "POST", "/members/create", name="Repetido", email=correo(), nfc_id=nfc)


def test_eliminar_miembro_cierra_su_cuenta(http, gym, duena, registrar):
    c = gym.cuenta_de(registrar)
    duena.ok("DELETE", f"/members/delete/{c.user['member_id']}")
    assert http.post("/auth/refresh", json={"refresh": c.sesion["refresh"]}).status_code == 401


def test_reportes(gym, duena):
    gym.vender(gym.miembro(name="=SUMA(A1)"), method="efectivo")
    rango = f"start={hoy()}&end={hoy()}"
    r = duena.ok("GET", f"/reports/financial?{rango}")
    assert r["count"] == 1 and r["total"] == 200
    texto = duena.pedir("GET", f"/reports/financial?{rango}&format=csv").text
    assert "'=SUMA(A1)" in texto and texto.startswith("\ufeffFecha")
    assert duena.ok("GET", f"/reports/membership?{rango}")["count"] == 1
    duena.falla(422, "bad_range", "GET", "/reports/attendance?start=2020-01-01&end=2026-01-01")
    mes = duena.ok("GET", "/dashboard/analytics?months=2")["months"][-1]
    assert (mes["members"], mes["new_members"], mes["revenue"]) == (1, 1, 200)


def test_una_recarga_no_es_un_ingreso_hasta_que_se_gasta(gym, duena):
    m = gym.miembro(saldo=300)
    assert duena.ok("GET", "/dashboard")["revenue"] == 0
    gym.vender(m)
    assert duena.ok("GET", "/dashboard")["revenue"] == 200


