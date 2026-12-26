"""Un solo formato de error para todos los servicios: {code, detail, fields?}."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class Falla(Exception):
    def __init__(self, estado: int, code: str, detail: str, fields: dict | None = None):
        super().__init__(detail)
        self.estado, self.code, self.detail, self.fields = estado, code, detail, fields

    def cuerpo(self) -> dict:
        cuerpo = {"code": self.code, "detail": self.detail}
        return cuerpo | {"fields": self.fields} if self.fields else cuerpo


def no_encontrado(que: str) -> Falla:
    return Falla(404, "not_found", f"No se encontró {que}.")


MENSAJES = {
    "missing": "Falta este dato",
    "string_too_short": "Escribe al menos {min_length} caracteres",
    "string_too_long": "Escribe como máximo {max_length} caracteres",
    "greater_than": "Debe ser mayor a {gt}",
    "greater_than_equal": "Debe ser {ge} o más",
    "less_than_equal": "Debe ser {le} o menos",
    "too_short": "Agrega al menos {min_length}",
    "too_long": "Como máximo {max_length}",
}
FORMAS = {
    "string_pattern_mismatch": "El formato no es válido", "date_from_datetime_parsing": "Pon una fecha válida",
    "date_parsing": "Pon una fecha válida", "datetime_from_date_parsing": "Pon una fecha válida",
    "int_parsing": "Debe ser un número entero", "int_from_float": "Debe ser un número entero",
    "literal_error": "Elige una de las opciones",
}


def _mensaje(error: dict) -> str:
    if error["type"] == "value_error":  # los que escriben nuestras propias validaciones
        return error["msg"].removeprefix("Value error, ")
    if texto := MENSAJES.get(error["type"]):
        return texto.format(**error.get("ctx", {}))
    return FORMAS.get(error["type"], "Este dato no es válido")


def instalar(app: FastAPI):
    @app.exception_handler(Falla)
    async def falla(_: Request, e: Falla):
        return JSONResponse(e.cuerpo(), status_code=e.estado)

    @app.exception_handler(RequestValidationError)
    async def invalido(_: Request, e: RequestValidationError):
        campos = {}
        for error in e.errors():
            nombre = ".".join(str(p) for p in error["loc"] if p not in ("body", "query", "path"))
            campos[nombre or "body"] = _mensaje(error)
        return JSONResponse(Falla(422, "invalid_data", "Hay datos que revisar.", campos).cuerpo(), status_code=422)
