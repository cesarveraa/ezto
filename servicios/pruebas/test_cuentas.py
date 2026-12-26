import pytest
from conftest import URL, Cuenta, correo


def entrar(http, email, clave="clave-larga"):
    return http.post("/auth/login", json={"email": email, "password": clave})


def test_registrar_gimnasio_y_entrar(http, duena):
    r = entrar(http, duena.user["email"].upper())
    assert r.status_code == 200 and r.json()["user"]["role"] == "gym_owner"
    assert entrar(http, duena.user["email"], "otra-clave").json()["code"] == "bad_credentials"
    assert entrar(http, correo()).json()["code"] == "bad_credentials"


def test_correo_repetido_y_datos_malos(http, duena, registrar):
    r = registrar("gym_owner", email=duena.user["email"], name="Otro gimnasio", address="Calle Falsa 1", phone="70000000",
                  opening_hours="6 a 22", capacity=5)
    assert r.status_code == 409 and r.json()["code"] == "email_taken"
    r = http.post("/auth/register", json={"full_name": "A", "email": "no", "password": "corta", "phone": "x", "user_type": "gym_owner"})
    assert r.status_code == 422 and {"full_name", "email", "password", "phone"} <= set(r.json()["fields"])


def test_sin_sesion_o_con_token_falso(http, duena):
    assert http.get("/members").json()["code"] == "not_signed_in"
    assert http.get("/members", headers={"Authorization": "Bearer nada"}).json()["code"] == "session_expired"
    cabeza, _, firma = duena.sesion["token"].split(".")
    import base64, json
    cuerpo = base64.urlsafe_b64encode(json.dumps({"sub": "x", "gym": "otro", "role": "gym_owner", "nivel": 3, "name": "x", "exp": 9999999999}).encode()).decode().rstrip("=")
    assert http.get("/members", headers={"Authorization": f"Bearer {cabeza}.{cuerpo}.{firma}"}).status_code == 401


def test_renovar_y_salir(http, duena):
    codigo = duena.sesion["refresh"]
    assert http.post("/auth/refresh", json={"refresh": codigo}).status_code == 200
    assert http.post("/auth/logout", json={"refresh": codigo}).status_code == 204
    assert http.post("/auth/refresh", json={"refresh": codigo}).status_code == 401


def test_cambiar_clave_cierra_las_otras_sesiones(http, duena):
    duena.falla(422, "bad_password", "POST", "/auth/password", current="no es", new="clave-nueva")
    nueva = duena.ok("POST", "/auth/password", current="clave-larga", new="clave-nueva")
    assert http.post("/auth/refresh", json={"refresh": duena.sesion["refresh"]}).status_code == 401
    assert http.post("/auth/refresh", json={"refresh": nueva["refresh"]}).status_code == 200
    assert entrar(http, duena.user["email"], "clave-nueva").status_code == 200


def test_demasiados_intentos(http):
    email = correo()
    assert [entrar(http, email).status_code for _ in range(9)] == [401] * 8 + [429]


def test_nadie_toma_la_ficha_de_otro(gym, duena, registrar):
    """Recepción inscribió a alguien con saldo; saber su correo no alcanza para quedarse con esa cuenta."""
    m = gym.miembro(saldo=100)
    r = gym.cuenta_de(registrar, email=m["email"])
    assert r.status_code == 409 and r.json()["code"] == "number_needed"
    r = gym.cuenta_de(registrar, email=m["email"], membership_number="EZ-NOESES")
    assert r.status_code == 409
    c = gym.cuenta_de(registrar, email=m["email"], membership_number=m["number"].lower())
    assert c.user["member_id"] == m["id"] and c.ok("GET", "/members/me")["balance"] == 100


def test_registro_de_miembro_nuevo(gym, duena, registrar):
    c = gym.cuenta_de(registrar, nombre="Persona Nueva", gender="other", training_goals=["gainMuscle"])
    ficha = c.ok("GET", "/members/me")
    assert ficha["name"] == "Persona Nueva" and not ficha["active"]
    c.ok("PATCH", "/auth/me", full_name="Persona Cambiada", phone="71111111")
    assert next(x for x in duena.ok("GET", "/members"))["name"] == "Persona Cambiada"


@pytest.mark.parametrize("nivel, puede, no_puede", [
    ("limited", ["/members", "/products", "/nfc/access/logs"], ["/payments", "/purchases", "/personal", "/promotions"]),
    ("standard", ["/members", "/payments", "/purchases", "/inventory"], ["/personal", "/dashboard/analytics", "/reports/financial?start=2026-01-01&end=2026-01-02"]),
    ("full", ["/personal", "/dashboard/analytics", "/payments"], []),
])
def test_niveles_de_acceso(gym, nivel, puede, no_puede):
    e = gym.empleado(nivel)
    for ruta in puede:
        assert e.pedir("GET", ruta).status_code == 200, ruta
    for ruta in no_puede:
        assert e.pedir("GET", ruta).status_code == 403, ruta
    assert (e.ok("GET", "/dashboard")["revenue"] is None) == (nivel == "limited")


def test_un_miembro_no_entra_al_panel(gym, registrar):
    c = gym.cuenta_de(registrar)
    for ruta in ("/members", "/dashboard", "/products", "/purchases", "/inventory", "/personal", "/nfc/access/logs", "/suppliers"):
        assert c.pedir("GET", ruta).status_code == 403, ruta
    c.falla(403, "forbidden", "POST", "/payments/topup", amount=100, method="efectivo")
    c.falla(403, "forbidden", "PUT", "/gym", name="Mío ahora", address="Calle 123", phone="70000000", opening_hours="24 h", capacity=1)


def test_quitar_a_alguien_del_personal(http, gym, duena):
    e = gym.empleado("standard")
    p = next(x for x in duena.ok("GET", "/personal") if x["email"] == e.user["email"])
    duena.ok("DELETE", f"/personal/delete/{p['id']}")
    assert http.post("/auth/refresh", json={"refresh": e.sesion["refresh"]}).status_code == 401
    assert entrar(http, e.user["email"]).status_code == 401


def test_solo_la_duena_da_acceso_completo(gym):
    gerente = gym.empleado("full")
    datos = dict(name="Alguien Más", role="trainer", schedule="Lunes a viernes")
    gerente.falla(403, "forbidden", "POST", "/personal/create", access_level="full", **datos)
    gerente.ok("POST", "/personal/create", access_level="limited", **datos)


def test_cada_gimnasio_ve_solo_lo_suyo(gym, duena, registrar):
    m, p = gym.miembro(plan=True), gym.producto()
    otra = registrar("gym_owner", name="Otro gimnasio", address="Calle Falsa 1", phone="70000000", opening_hours="6 a 22", capacity=5)
    assert otra.ok("GET", "/members") == [] and otra.ok("GET", "/products") == [] and otra.ok("GET", "/payments")["total"] == 0
    otra.falla(404, "not_found", "PATCH", f"/members/update/{m['id']}", name="Robado", email=correo())
    otra.falla(404, "not_found", "POST", "/nfc/access", member_id=m["id"])
    otra.falla(404, "not_found", "POST", "/purchases/create", items=[{"product_id": p["id"], "quantity": 1}], payment_method="efectivo")
    otra.falla(404, "not_found", "POST", "/memberships/create", member_id=m["id"], plan_id=gym.plan["id"], method="efectivo")
    pago = duena.ok("GET", "/payments")["items"][0]
    otra.falla(404, "not_found", "POST", f"/payments/{pago['id']}/refund")


def test_lo_interno_no_se_puede_llamar_desde_fuera(http, gym, duena):
    r = duena.pedir("POST", "/interno/cobrar", json={})
    # La puerta de entrada ni lo publica (404); directo al servicio, el token de una persona no sirve (403).
    assert r.status_code == (404 if URL else 403)


def test_cuenta_sale_del_registro(http, duena):
    assert isinstance(duena, Cuenta) and any(g["id"] == duena.user["gym_id"] for g in http.get("/auth/gyms").json())
