import pytest
from conftest import URL, tarjeta
from test_socios import a_la_vez


def existencias(duena, p):
    return next(x for x in duena.ok("GET", "/products") if x["id"] == p["id"])["current_stock"]


def vender(p, n=1, **datos):
    return {"items": [{"product_id": p["id"], "quantity": n}], "payment_method": "efectivo"} | datos


def test_venta_con_saldo_y_devolucion(gym, duena):
    m, p = gym.miembro(saldo=100), gym.producto()
    v = duena.ok("POST", "/purchases/create", vender(p, 2, client_id=m["id"], payment_method="saldo"))
    assert (v["status"], v["total_amount"], v["balance"]) == ("completada", 40, 60) and existencias(duena, p) == 8
    assert duena.ok("GET", "/payments")["items"][0]["concept"] == "2 × Producto"
    duena.ok("POST", f"/purchases/{v['id']}/refund")
    duena.falla(409, "not_refundable", "POST", f"/purchases/{v['id']}/refund")
    assert gym.saldo(m) == 100 and existencias(duena, p) == 10


def test_pagar_pasando_la_tarjeta(gym, duena):
    nfc, p = tarjeta(), gym.producto()
    gym.miembro(saldo=25, nfc_id=nfc)
    assert duena.ok("POST", "/purchases/create", vender(p, nfc_id=nfc, payment_method="saldo"))["balance"] == 5
    duena.falla(409, "insufficient_balance", "POST", "/purchases/create", vender(p, nfc_id=nfc, payment_method="saldo"))
    assert existencias(duena, p) == 9 and duena.ok("GET", "/purchases")["items"][0]["status"] == "cancelada"
    duena.falla(404, "unknown_card", "POST", "/purchases/create", vender(p, nfc_id=tarjeta(), payment_method="saldo"))
    duena.falla(422, "member_required", "POST", "/purchases/create", vender(p, payment_method="saldo"))


def test_no_se_vende_lo_que_no_hay(gym, duena):
    p = gym.producto(stock=3)
    estados = a_la_vez(8, lambda: duena.pedir("POST", "/purchases/create", json=vender(p)).status_code)
    assert estados.count(201) == 3 and estados.count(409) == 5 and existencias(duena, p) == 0


def test_movimientos(gym, duena):
    p = gym.producto(stock=10)
    mover = lambda tipo, n, **d: duena.ok("POST", "/inventory/create", dict(product_id=p["id"], movement_type=tipo, quantity=n, reason="Prueba") | d)
    assert mover("entrada", 5, supplier_id=p["supplier_id"], unit_cost=9.5)["stock_after"] == 15
    assert mover("salida", 3)["quantity"] == -3
    assert mover("ajuste", 4)["quantity"] == -8  # se contaron 4 en el estante
    duena.falla(409, "out_of_stock", "POST", "/inventory/create", product_id=p["id"], movement_type="salida", quantity=5, reason="De más")
    assert sum(m["quantity"] for m in duena.ok("GET", f"/inventory?product_id={p['id']}")) == existencias(duena, p) == 4
    assert duena.ok("GET", "/store/summary")["low_stock"][0]["id"] == p["id"]
    duena.falla(409, "supplier_in_use", "DELETE", f"/suppliers/delete/{p['supplier_id']}")


def test_datos_del_producto(gym, duena):
    p = gym.producto()
    base = {k: p[k] for k in ("name", "sku", "category", "purchase_price", "sale_price", "supplier_id")}
    duena.falla(409, "sku_taken", "POST", "/products/create", base)
    for mal in ({"sale_price": 5}, {"sale_price": 20.555}, {"barcode": "12"}, {"image": "data:image/svg+xml;base64,PHN2Zz4="}, {"image": "data:image/png;base64,PHN2Zz4="}):
        duena.falla(422, "invalid_data", "POST", "/products/create", base | {"sku": "OTRO-1"} | mal)
    duena.ok("PATCH", f"/products/update/{p['id']}", base | {"status": "descontinuado"})
    duena.falla(409, "discontinued", "POST", "/purchases/create", vender(p))
    assert existencias(duena, p) == 10


@pytest.mark.skipif(bool(URL), reason="hay que cortar la conexión entre servicios desde dentro")
def test_si_socios_no_responde_no_se_cobra_dos_veces(gym, duena, monkeypatch, adelantar):
    from ezto.comun.interno import SinRespuesta
    from ezto.tienda import rutas
    m, p, llamar = gym.miembro(saldo=100), gym.producto(), rutas.llamar

    def cobra_y_se_corta(servicio, nombre, **datos):
        r = llamar(servicio, nombre, **datos)
        if nombre == "cobrar":
            raise SinRespuesta(servicio)
        return r

    monkeypatch.setattr(rutas, "llamar", cobra_y_se_corta)
    v = duena.ok("POST", "/purchases/create", vender(p, client_id=m["id"], payment_method="saldo"))
    assert v["status"] == "pendiente" and gym.saldo(m) == 80
    monkeypatch.setattr(rutas, "llamar", llamar)
    adelantar(seconds=30)
    assert duena.ok("GET", "/purchases")["items"][0]["status"] == "completada"
    assert gym.saldo(m) == 80 and existencias(duena, p) == 9
