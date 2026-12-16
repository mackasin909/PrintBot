"""Принтер на другом компьютере: сервер (VPS) отдаёт задания программе agent.py.

Функции те же, что у printer.py, поэтому очереди всё равно, где стоит принтер.

agent.py сам раз в пару секунд спрашивает сервер, есть ли работа (poll), скачивает PDF и присылает результат.
Ключ задания не меняется при повторах, а agent.py помнит, что уже напечатал, поэтому после обрыва связи
или перезапуска сервера задание можно спокойно предложить ещё раз: второй раз оно не напечатается.
"""

import hmac
import logging
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from . import config
from .printer import PrintError, State

log = logging.getLogger("printbot.remote")

ONLINE_FOR = 20         # столько секунд после последнего опроса считаем компьютер на связи
START_TIMEOUT = 60      # за это время agent.py должен скачать файл
MAX_TAKES = 5           # столько раз пробуем скачать
LOST_TIMEOUT = 600      # печать началась, а связь пропала: столько ждём результата
POLL = 0.25


class NotStarted(PrintError):
    """Задание не начинали печатать: его можно вернуть в очередь."""


@dataclass
class _Offer:
    key: str
    pdf: Path
    sheets: int
    duplex: bool
    started: bool = False
    takes: int = 0  # сколько раз начинали скачивать
    result: tuple[bool, str] | None = None


_lock = threading.Lock()
_offer: _Offer | None = None
_seen = float("-inf")
_state = State(False, "agent", "Компьютер с принтером не на связи")
_name = ""


def _online() -> bool:
    return time.monotonic() - _seen < ONLINE_FOR


# ------------------ для очереди печати ------------------
def state() -> State:
    with _lock:
        return _state if _online() else State(False, "agent", "Компьютер с принтером не на связи")


def printer_name() -> str:
    return _name


def remove_from_spool(document: str) -> int:
    return 0  # повторы отсекает agent.py по ключу


def print_pdf(pdf: Path, sheets: int, duplex: bool = False, tick: Callable[[], None] = lambda: None) -> None:
    """Предлагает файл компьютеру с принтером и возвращается, когда он подтвердил печать."""
    global _offer
    offer = _Offer(pdf.stem, pdf, sheets, duplex)
    with _lock:
        _offer = offer
    waiting_since = time.monotonic()
    try:
        while True:
            tick()
            with _lock:
                now = time.monotonic()
                if offer.result:
                    ok, error = offer.result
                    if ok:
                        return
                    raise PrintError(error or "Принтер не напечатал файл")
                if offer.started:
                    waiting_since = now
                    if now - _seen > LOST_TIMEOUT:
                        raise PrintError("Пропала связь с компьютером точки")
                elif not _online():
                    raise NotStarted("Компьютер с принтером не на связи")
                elif now - waiting_since > START_TIMEOUT or offer.takes >= MAX_TAKES:
                    raise PrintError("Компьютер с принтером не смог скачать файл")
            time.sleep(POLL)
    finally:
        with _lock:
            _offer = None


# ------------------ для agent.py (через API) ------------------
def poll(current: State, name: str, active: str | None) -> dict | None:
    """Компьютер на связи. Возвращает задание, если он его ещё не взял."""
    global _seen, _state, _name
    with _lock:
        _seen, _state, _name = time.monotonic(), current, name
        if not _offer or _offer.result:
            return None
        if active == _offer.key:
            _offer.started = True  # в том числе после перезапуска сервера посреди печати
            return None
        _offer.started = False  # скачивание сорвалось
        return {"key": _offer.key, "sheets": _offer.sheets, "duplex": _offer.duplex}


def take_file(key: str) -> Path | None:
    with _lock:
        if not _offer or _offer.key != key or _offer.result:
            return None
        _offer.started = True
        _offer.takes += 1
        return _offer.pdf


def finish(key: str, ok: bool, error: str) -> bool:
    """False — сервер это задание сейчас не ждёт (перезапустился или уже вернул листы)."""
    with _lock:
        if not _offer or _offer.key != key:
            log.warning("Результат задания %s пришёл, когда его не ждали (напечатано: %s)", key, ok)
            return False
        _offer.result = (ok, error)
        return True


def check_key(header: str | None) -> bool:
    return bool(config.AGENT_KEY) and hmac.compare_digest(
        (header or "").encode(), f"Agent {config.AGENT_KEY}".encode()
    )
