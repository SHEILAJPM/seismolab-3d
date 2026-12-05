"""Tope diario de llamadas a la IA (protege el crédito de Anthropic cuando el backend es público, p. ej. en Render).

SEISMOLAB_AI_DAILY_LIMIT: número de usos de IA por día (UTC) para todo el servidor. Sin definir = sin tope (uso local).
El contador vive en memoria: se reinicia al reiniciar el servicio.
"""
import os
import threading
from datetime import datetime, timezone

_lock = threading.Lock()
_day = None
_used = 0


def limit() -> int | None:
    v = os.environ.get('SEISMOLAB_AI_DAILY_LIMIT', '').strip()
    return int(v) if v.isdigit() else None


def take() -> bool:
    """Reserva un uso de IA. False si se alcanzó el tope del día."""
    global _day, _used
    lim = limit()
    if lim is None:
        return True
    today = datetime.now(timezone.utc).date()
    with _lock:
        if _day != today:
            _day, _used = today, 0
        if _used >= lim:
            return False
        _used += 1
        return True


MESSAGE = 'Se alcanzó el tope diario de uso de IA de este servidor (SEISMOLAB_AI_DAILY_LIMIT). Vuelve a intentarlo mañana o ejecútalo en local.'
