from sqlalchemy import select
from sqlalchemy.orm import Session

from ..comun.ejemplos import CLAVE, GYM, id_de, miembros
from .modelos import Gym, Personal, Usuario
from .rutas import cifrar


def cargar(s: Session):
    if s.scalar(select(Gym.id).limit(1)):
        return
    s.add(Gym(id=GYM, name="Gimnasio Altura", address="Calle Los Pinos 100, La Paz", phone="70000000",
              opening_hours="Lunes a viernes 6:00 a 22:00, sábados 8:00 a 14:00",
              services_offered=["weights", "cardio", "groupClasses", "personalTraining"], capacity=60))
    personal = [("Diego Quispe", "receptionist", "Lunes a viernes, 6:00 a 14:00", "standard"),
                ("Andrea Lima", "trainer", "Lunes, miércoles y viernes, 7:00 a 12:00", "limited"),
                ("Marco Villca", "trainer", "Martes y jueves, 16:00 a 21:00", "limited"),
                ("Silvia Torrez", "manager", "Lunes a viernes, 9:00 a 17:00", "full"),
                ("Ramiro Chávez", "maintenance", "Lunes a sábado, 5:30 a 9:00", "limited")]
    for i, (nombre, rol, horario, acceso) in enumerate(personal):
        s.add(Personal(id=id_de(f"personal-{i}"), gym_id=GYM, name=nombre, role=rol, schedule=horario, access_level=acceso))
    s.flush()
    primero = miembros()[0]
    cuentas = [("duena", "duena@example.com", "Valeria Rojas", "gym_owner", {}),
               ("recepcion", "recepcion@example.com", "Diego Quispe", "gym_employee", {"personal_id": id_de("personal-0")}),
               ("entrenadora", "entrenadora@example.com", "Andrea Lima", "gym_employee", {"personal_id": id_de("personal-1")}),
               ("miembro", primero.email, primero.name, "gym_member", {"member_id": primero.id})]
    for clave, correo, nombre, rol, extra in cuentas:
        s.add(Usuario(id=id_de(f"cuenta-{clave}"), gym_id=GYM, email=correo, full_name=nombre, phone="70000001",
                      password_hash=cifrar(CLAVE), role=rol, **extra))
    s.commit()
