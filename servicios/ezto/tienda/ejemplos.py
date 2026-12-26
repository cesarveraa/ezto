from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..comun.datos import hoy, momento
from ..comun.ejemplos import GYM, PRODUCTOS, VENDEDORES, id_de, ventas
from .modelos import Detalle, Movimiento, Producto, Proveedor, Venta

PROVEEDORES = [
    ("Distribuidora Refresca", "pedidos@refresca.example.com", "Av. Buenos Aires 1200, La Paz", "Contado"),
    ("Suplementos del Sur", "ventas@suplementos.example.com", "Calle 15 de Calacoto 40, La Paz", "15 días"),
    ("Implementos Fuerza", "contacto@fuerza.example.com", "Av. 6 de Marzo 300, El Alto", "30 días"),
    ("Textiles Andinos", "taller@textiles.example.com", "Calle Murillo 870, La Paz", "Mitad por adelantado"),
]
BAJOS = {2: 5, 7: 2, 12: 0}  # productos que hoy están por acabarse


def cargar(s: Session):
    if s.scalar(select(Proveedor.id).limit(1)):
        return
    for i, (nombre, correo, direccion, plazo) in enumerate(PROVEEDORES):
        s.add(Proveedor(id=id_de(f"proveedor-{i}"), gym_id=GYM, name=nombre, contact_email=correo, phone=f"7100000{i}",
                        address=direccion, payment_terms=plazo))
    s.flush()
    salidas: dict[int, list] = {i: [] for i in range(len(PRODUCTOS))}
    for v in ventas():
        for p, n in v.articulos:
            salidas[p].append((v.momento, n, v))
    for i, (nombre, sku, categoria, compra, precio, minimo, proveedor) in enumerate(PRODUCTOS):
        producto = id_de(f"producto-{i}")
        s.add(Producto(id=producto, gym_id=GYM, name=nombre, sku=sku, category=categoria, purchase_price=compra * 100,
                       sale_price=precio * 100, min_stock=minimo, supplier_id=id_de(f"proveedor-{proveedor}"),
                       current_stock=BAJOS.get(i, minimo * 3), expiration_date=hoy() + timedelta(days=200) if i < 6 else None))
        s.flush()
        _movimientos(s, i, producto, compra, proveedor, salidas[i])
    for v in ventas():
        s.add(Venta(id=v.id, gym_id=GYM, client_id=v.cliente.id if v.cliente else None,
                    client_name=v.cliente.name if v.cliente else "", payment_method=v.metodo, total_amount=v.total,
                    status="completada", seller=v.vendedor, sale_date=v.momento,
                    items=[Detalle(product_id=id_de(f"producto-{p}"), name=PRODUCTOS[p][0], quantity=n,
                                   unit_price=PRODUCTOS[p][4] * 100) for p, n in v.articulos]))
    s.commit()


def _movimientos(s: Session, i: int, producto: str, compra: int, proveedor: int, salidas: list):
    """Compras mensuales y ventas que, sumadas, dan justo las existencias de hoy."""
    final = BAJOS.get(i, PRODUCTOS[i][5] * 3)
    inicio = hoy() - timedelta(days=151)
    total = final + sum(n for _, n, _ in salidas)
    primera = -(-total * 2 // 5)
    entradas = [(momento(inicio), primera)]
    resto = total - primera
    entradas += [(momento(inicio + timedelta(days=30 * k)), n) for k, n in ((1, resto - resto // 2), (3, resto // 2)) if n]
    hechos = sorted([(t, n, None) for t, n in entradas] + [(t, -n, v) for t, n, v in salidas], key=lambda x: x[0])
    stock = 0
    for cuando, cambio, venta in hechos:
        stock += cambio
        s.add(Movimiento(gym_id=GYM, product_id=producto, movement_type="entrada" if cambio > 0 else "salida", quantity=cambio,
                         stock_after=stock, reason="Compra al proveedor" if cambio > 0 else "Venta",
                         supplier_id=None if venta else id_de(f"proveedor-{proveedor}"),
                         unit_cost=None if venta else compra * 100, sale_id=venta.id if venta else None,
                         responsible=venta.vendedor if venta else VENDEDORES[1], movement_date=cuando))
