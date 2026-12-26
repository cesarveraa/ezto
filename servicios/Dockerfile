FROM python:3.13-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY ezto ezto

# La carpeta donde los servicios comparten el secreto con que se firman las sesiones.
RUN useradd --system ezto && mkdir /secreto && chown ezto /secreto
USER ezto
ENV CARPETA_DATOS=/secreto

EXPOSE 8000
HEALTHCHECK --interval=5s --timeout=3s --start-period=20s --retries=12 \
  CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/salud', timeout=2)"
CMD ["uvicorn", "--factory", "ezto.servicio:crear_app", "--host", "0.0.0.0", "--port", "8000"]
