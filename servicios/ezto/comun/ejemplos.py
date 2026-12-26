"""Datos de ejemplo, inventados, que comparten los cuatro servicios.

Cada servicio llena su propia base sin hablar con los demás: por eso los identificadores y las ventas se calculan
aquí, siempre iguales para un mismo día.
"""

import random
import uuid
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from functools import lru_cache

from .datos import hoy, momento

CLAVE = "ezto1234"
_ESPACIO = uuid.UUID("5e2f0d6a-6a0e-4b52-9d0e-2f1f1b1f7c11")


def id_de(nombre: str) -> str:
    return uuid.uuid5(_ESPACIO, nombre).hex


GYM = id_de("gimnasio")
VENDEDORES = ("Valeria Rojas", "Diego Quispe")

NOMBRES = """Camila Flores|Mateo Mamani|Lucía Vargas|Andrés Choque|Sofía Gutiérrez|Rodrigo Condori|Paola Salazar|
Sebastián Rocha|Daniela Aguilar|Gabriel Limachi|Natalia Peña|Joaquín Arce|Mariana Ticona|Álvaro Medina|Carla Huanca|
Nicolás Paredes|Fernanda Soria|Bruno Calle|Valentina Cruz|Iván Morales|Alejandra Poma|Tomás Ibáñez|Gabriela Nina|
Martín Zeballos|Julieta Alarcón|Óscar Laura|Renata Molina|Emilio Tarifa|Ximena Copa|Samuel Orellana|Claudia Vela|
Hugo Mendieta|Micaela Apaza|Leonardo Rivas|Noelia Castro|Pablo Siles|Rocío Marca|Esteban Luna|Tatiana Uría|
Franco Beltrán|Isabel Callisaya|Simón Duarte""".replace("\n", "").split("|")


@dataclass(frozen=True)
class EjemploMiembro:
    id: str
    name: str
    email: str
    ingreso: date


@lru_cache
def miembros() -> list[EjemploMiembro]:
    azar = random.Random(4)
    lista = []
    for i, nombre in enumerate(NOMBRES):
        correo = "miembro@example.com" if i == 0 else f"{sin_acentos(nombre).lower().replace(' ', '.')}@example.com"
        # Entran cada vez más seguido: el gimnasio viene creciendo.
        dias = 200 if i == 0 else int(205 * (1 - (i / len(NOMBRES)) ** 0.8)) + azar.randint(1, 6)
        lista.append(EjemploMiembro(id_de(f"miembro-{i}"), nombre, correo, hoy() - timedelta(days=dias)))
    return lista


def sin_acentos(texto: str) -> str:
    return texto.translate(str.maketrans("áéíóúñÁÉÍÓÚ", "aeiounAEIOU"))


# (nombre, código, categoría, compra, venta, mínimo, proveedor), precios en bolivianos
PRODUCTOS = [
    ("Agua sin gas 600 ml", "AGUA-600", "bebidas", 3, 6, 24, 0),
    ("Bebida isotónica 500 ml", "ISO-500", "bebidas", 7, 12, 18, 0),
    ("Batido de proteína listo 330 ml", "BATIDO-330", "bebidas", 14, 22, 12, 0),
    ("Proteína de suero 1 kg", "PROT-SUERO-1", "suplementos", 210, 290, 4, 1),
    ("Creatina monohidratada 300 g", "CREA-300", "suplementos", 120, 175, 4, 1),
    ("Barra de proteína", "BARRA-PROT", "suplementos", 9, 15, 20, 1),
    ("Guantes de entrenamiento", "GUANTE-ENT", "accesorios", 48, 80, 5, 2),
    ("Cinturón de levantamiento", "CINTURON-01", "accesorios", 110, 165, 3, 2),
    ("Cuerda para saltar", "CUERDA-01", "equipo", 25, 45, 5, 2),
    ("Banda elástica media", "BANDA-MED", "equipo", 22, 40, 6, 2),
    ("Botella EzTo 750 ml", "BOTELLA-750", "accesorios", 28, 50, 8, 3),
    ("Polera deportiva", "POLERA-DEP", "ropa", 55, 95, 6, 3),
    ("Toalla de microfibra", "TOALLA-MF", "accesorios", 18, 35, 8, 3),
    ("Candado para casillero", "CANDADO-01", "otros", 15, 28, 5, 2),
]


@dataclass(frozen=True)
class EjemploVenta:
    id: str
    cliente: EjemploMiembro | None
    articulos: tuple[tuple[int, int], ...]  # (posición en PRODUCTOS, cantidad)
    total: int
    metodo: str
    vendedor: str
    momento: datetime

    @property
    def concepto(self) -> str:
        return ", ".join(f"{n} × {PRODUCTOS[p][0]}" if n > 1 else PRODUCTOS[p][0] for p, n in self.articulos)


@lru_cache
def ventas() -> list[EjemploVenta]:
    azar = random.Random(11)
    pesos = [16, 10, 8, 2, 2, 12, 2, 1, 2, 2, 3, 2, 3, 2]
    lista = []
    for atras in range(150, -1, -1):
        dia = hoy() - timedelta(days=atras)
        if dia.weekday() == 6:
            continue
        for n in range(azar.choice((1, 1, 2, 2, 3))):
            elegidos = sorted(set(azar.choices(range(len(PRODUCTOS)), pesos, k=azar.choice((1, 1, 1, 2)))))
            articulos = tuple((p, azar.choice((1, 1, 2)) if PRODUCTOS[p][4] < 30 else 1) for p in elegidos)
            presentes = [m for m in miembros() if m.ingreso <= dia]
            cliente = azar.choice(presentes) if presentes and azar.random() < 0.7 else None
            metodo = azar.choice(("saldo", "saldo", "qr", "efectivo")) if cliente else azar.choice(("efectivo", "qr"))
            cuando = momento(dia, time(azar.randint(7, 20), azar.randint(0, 59)))
            vendedor = azar.choice(VENDEDORES)
            if atras == 0 and cuando > momento_actual():
                continue
            lista.append(EjemploVenta(id_de(f"venta-{atras}-{n}"), cliente, articulos,
                                      sum(PRODUCTOS[p][4] * 100 * c for p, c in articulos), metodo, vendedor, cuando))
    return lista


def momento_actual() -> datetime:
    from .base import ahora
    return ahora()


# Un evento de pago con inscritos, que la agenda guarda como reservas y socios como cobros.
EVENTO = ("Competencia interna de fuerza", 40)
INSCRITOS = (1, 4, 7, 9, 12)


def dia_evento() -> date:
    """El sábado que cae entre ocho y catorce días después de hoy."""
    base = hoy() + timedelta(days=8)
    return base + timedelta(days=(5 - base.weekday()) % 7)
