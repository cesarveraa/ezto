"""Tipos y ayudas que comparten los servicios: fechas de La Paz, dinero y textos."""

import calendar
from datetime import date, datetime, time, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from .base import ahora

LA_PAZ = timezone(timedelta(hours=-4))


def hoy() -> date:
    return ahora().astimezone(LA_PAZ).date()


def dia_de(instante: datetime) -> date:
    return instante.astimezone(LA_PAZ).date()


def momento(dia: date, hora: time = time()) -> datetime:
    """El instante exacto de una fecha y hora de La Paz."""
    return datetime.combine(dia, hora, LA_PAZ)


def mas_meses(dia: date, meses: int) -> date:
    """Suma meses de calendario; el 31 de enero más un mes es el último día de febrero."""
    total = dia.year * 12 + dia.month - 1 + meses
    anio, mes = divmod(total, 12)
    return date(anio, mes + 1, min(dia.day, calendar.monthrange(anio, mes + 1)[1]))


def a_centavos(monto) -> int:
    return int((Decimal(str(monto)) * 100).quantize(Decimal(1), ROUND_HALF_UP))


def a_bs(centavos: int) -> float:
    return round(centavos / 100, 2)


class Entrada(BaseModel):
    """Base de los datos que llegan: sin campos desconocidos y sin espacios sobrantes."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def _dos_decimales(v: float) -> float:
    if abs(v * 100 - round(v * 100)) > 1e-6:
        raise ValueError("Usa como máximo dos decimales")
    return v


Monto = Annotated[float, Field(gt=0, le=100_000), AfterValidator(_dos_decimales)]
Nombre = Annotated[str, StringConstraints(min_length=3, max_length=100)]
Texto = Annotated[str, StringConstraints(max_length=500)]
Correo = Annotated[
    str, StringConstraints(to_lower=True, max_length=120, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s.]{2,}$")
]
Telefono = Annotated[str, StringConstraints(max_length=25, pattern=r"^$|^\+?[0-9][0-9 \-]{5,}$")]


def _sin_separadores(v: str) -> str:
    return v.replace(":", "").replace("-", "").upper()


# El número de la tarjeta, como sea que lo entregue el lector: 04:a3:1f..., 04-A3-1F... o 04A31F...
Tarjeta = Annotated[str, StringConstraints(pattern=r"^([0-9A-Fa-f]{2}[:\-]?){4,10}$"), AfterValidator(_sin_separadores)]
