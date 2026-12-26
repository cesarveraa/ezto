import random
from datetime import time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..comun.base import ahora
from ..comun.datos import hoy, momento
from ..comun.ejemplos import EVENTO, GYM, INSCRITOS, dia_evento, id_de, miembros
from .modelos import Clase, Evento, Reserva
from .rutas import DIAS

CLASES = [
    ("Yoga", "Posturas y respiración para empezar o terminar el día sin apuro.", "Andrea Lima", 14, "Sala 1",
     [(0, "07:00", "08:00"), (2, "07:00", "08:00"), (4, "18:30", "19:30")]),
    ("Spinning", "Bicicleta con música y cambios de ritmo, para todos los niveles.", "Marco Villca", 12, "Sala 2",
     [(1, "19:00", "19:50"), (3, "19:00", "19:50"), (5, "09:00", "09:50")]),
    ("Funcional", "Circuito con el propio peso, cajón y bandas elásticas.", "Marco Villca", 16, "Área funcional",
     [(1, "17:30", "18:20"), (3, "17:30", "18:20")]),
    ("Boxeo", "Técnica, saco y mucha cuerda. Trae tus vendas.", "Andrea Lima", 10, "Sala 3",
     [(0, "19:00", "20:00"), (2, "19:00", "20:00"), (4, "19:30", "20:30")]),
    ("Zumba", "Una hora de baile para sudar sin darse cuenta.", "Andrea Lima", 20, "Sala 1",
     [(1, "08:00", "09:00"), (3, "08:00", "09:00"), (5, "10:30", "11:30")]),
]


def cargar(s: Session):
    if s.scalar(select(Clase.id).limit(1)):
        return
    azar = random.Random(3)
    gusto = {"Yoga": 0.5, "Spinning": 0.75, "Funcional": 0.4, "Boxeo": 0.6, "Zumba": 0.35}
    todos = miembros()
    for i, (nombre, detalle, instructor, cupo, sala, sesiones) in enumerate(CLASES):
        clase = Clase(id=id_de(f"clase-{i}"), gym_id=GYM, name=nombre, description=detalle, instructor=instructor, capacity=cupo,
                      location=sala, sessions=[{"day": DIAS[d], "start_time": a, "end_time": b} for d, a, b in sesiones])
        s.add(clase)
        s.flush()
        for n in range(-30, 7):
            dia = hoy() + timedelta(days=n)
            for d, inicio, _ in sesiones:
                if d != dia.weekday():
                    continue
                pasada = momento(dia, time.fromisoformat(inicio)) < ahora()
                candidatos = [m for j, m in enumerate(todos) if m.ingreso <= dia and j % 7 != 6 and j not in (0, 17, 39, 41)]
                cuantos = min(cupo, max(1, round(cupo * gusto[nombre] * azar.uniform(0.6, 1.2) * (1 if n <= 1 else 0.6))))
                for m in azar.sample(candidatos, min(cuantos, len(candidatos))):
                    s.add(Reserva(gym_id=GYM, member_id=m.id, member_name=m.name, class_id=clase.id, reservation_date=dia,
                                  start_time=inicio, status="completed" if pasada and azar.random() < 0.88 else "active"))
    # La cuenta de miembro de ejemplo ya tiene una clase reservada.
    dia = next(hoy() + timedelta(days=n) for n in range(1, 8) if (hoy() + timedelta(days=n)).weekday() == 2)
    s.add(Reserva(gym_id=GYM, member_id=todos[0].id, member_name=todos[0].name, class_id=id_de("clase-0"),
                  reservation_date=dia, start_time="07:00"))

    dia = dia_evento()
    s.add(Evento(id=id_de("evento-0"), gym_id=GYM, name=EVENTO[0], price=EVENTO[1] * 100, capacity=30, organizer="Marco Villca",
                 description="Sentadilla, press y peso muerto por categorías. Incluye hidratación.", event_type="Competencia",
                 start_time=momento(dia, time(9)), end_time=momento(dia, time(13)), location="Área de pesas"))
    s.add(Evento(id=id_de("evento-1"), gym_id=GYM, name="Taller de alimentación deportiva", price=0, capacity=25,
                 description="Qué comer antes y después de entrenar, con productos del mercado.", event_type="Taller",
                 organizer="Andrea Lima", start_time=momento(dia - timedelta(days=3), time(18, 30)),
                 end_time=momento(dia - timedelta(days=3), time(20)), location="Sala 1"))
    s.flush()
    for i in INSCRITOS:
        s.add(Reserva(id=id_de(f"inscrito-{i}"), gym_id=GYM, member_id=todos[i].id, member_name=todos[i].name,
                      event_id=id_de("evento-0"), reservation_date=dia, start_time="09:00", paid=EVENTO[1] * 100))
    s.commit()
