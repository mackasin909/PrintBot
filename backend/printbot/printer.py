"""Принтер Windows: настоящее состояние и печать с подтверждением.

SumatraPDF только передаёт файл в очередь Windows и завершается с кодом 0, даже если принтер выключен.
Поэтому за заданием следим сами через диспетчер печати (winspool) и считаем его напечатанным,
только когда Windows отдала его принтеру целиком.
"""

import ctypes
import logging
import subprocess
import sys
import time
from ctypes import wintypes as w
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from . import config

log = logging.getLogger("printbot.printer")

ATTR_WORK_OFFLINE = 0x400  # Windows ставит, когда USB-принтер выключен или отсоединён

# Порядок важен: показываем первую подходящую причину.
PRINTER_PROBLEMS = [
    (0x00000080 | 0x00001000, "offline", "Принтер выключен или не подключён"),
    (0x00000008, "jam", "В принтере замялась бумага"),
    (0x00000010 | 0x00000040, "paper", "В принтере закончилась бумага"),
    (0x00400000, "door", "У принтера открыта крышка"),
    (0x00040000, "toner", "В принтере закончился тонер"),
    (0x00000001, "paused", "Печать приостановлена в Windows"),
    (0x00000002 | 0x00100000, "error", "Принтер сообщает об ошибке"),
]

JOB_PAUSED, JOB_ERROR, JOB_DELETING = 0x1, 0x2, 0x4
JOB_OFFLINE, JOB_PAPEROUT, JOB_PRINTED, JOB_DELETED = 0x20, 0x40, 0x80, 0x100
JOB_BLOCKED, JOB_INTERVENTION, JOB_COMPLETE = 0x200, 0x400, 0x1000
CONTROL_DELETE, CONTROL_RETAIN, CONTROL_RELEASE = 5, 8, 9

POLL = 0.25
PROBLEM_TIMEOUT = 60        # столько ждём, пока включат принтер или добавят бумагу
BASE_TIMEOUT = 180          # разогрев и передача
SECONDS_PER_SHEET = 15


class PrintError(Exception):
    """Сообщение видно студенту и админу."""


@dataclass
class State:
    ready: bool
    code: str
    text: str


class _PRINTER_INFO_2(ctypes.Structure):
    _fields_ = [
        ("pServerName", w.LPWSTR), ("pPrinterName", w.LPWSTR), ("pShareName", w.LPWSTR), ("pPortName", w.LPWSTR),
        ("pDriverName", w.LPWSTR), ("pComment", w.LPWSTR), ("pLocation", w.LPWSTR), ("pDevMode", ctypes.c_void_p),
        ("pSepFile", w.LPWSTR), ("pPrintProcessor", w.LPWSTR), ("pDatatype", w.LPWSTR), ("pParameters", w.LPWSTR),
        ("pSecurityDescriptor", ctypes.c_void_p), ("Attributes", w.DWORD), ("Priority", w.DWORD),
        ("DefaultPriority", w.DWORD), ("StartTime", w.DWORD), ("UntilTime", w.DWORD), ("Status", w.DWORD),
        ("cJobs", w.DWORD), ("AveragePPM", w.DWORD),
    ]


class _JOB_INFO_1(ctypes.Structure):
    _fields_ = [
        ("JobId", w.DWORD), ("pPrinterName", w.LPWSTR), ("pMachineName", w.LPWSTR), ("pUserName", w.LPWSTR),
        ("pDocument", w.LPWSTR), ("pDatatype", w.LPWSTR), ("pStatus", w.LPWSTR), ("Status", w.DWORD),
        ("Priority", w.DWORD), ("Position", w.DWORD), ("TotalPages", w.DWORD), ("PagesPrinted", w.DWORD),
        ("Submitted", w.WORD * 8),  # SYSTEMTIME
    ]


def _spool():
    lib = ctypes.WinDLL("winspool.drv", use_last_error=True)
    ptr = ctypes.POINTER
    lib.OpenPrinterW.argtypes = [w.LPWSTR, ptr(w.HANDLE), ctypes.c_void_p]
    lib.ClosePrinter.argtypes = [w.HANDLE]
    lib.GetPrinterW.argtypes = [w.HANDLE, w.DWORD, ctypes.c_void_p, w.DWORD, ptr(w.DWORD)]
    lib.EnumJobsW.argtypes = [
        w.HANDLE, w.DWORD, w.DWORD, w.DWORD, ctypes.c_void_p, w.DWORD, ptr(w.DWORD), ptr(w.DWORD)
    ]
    lib.SetJobW.argtypes = [w.HANDLE, w.DWORD, w.DWORD, ctypes.c_void_p, w.DWORD]
    lib.GetDefaultPrinterW.argtypes = [w.LPWSTR, ptr(w.DWORD)]
    return lib


class _Open:
    """Открытый принтер: with _Open(name) as (lib, handle)."""

    def __init__(self, name: str):
        self.name = name

    def __enter__(self):
        self.lib, self.handle = _spool(), w.HANDLE()
        if not self.lib.OpenPrinterW(self.name, ctypes.byref(self.handle), None):
            raise ctypes.WinError(ctypes.get_last_error())
        return self.lib, self.handle

    def __exit__(self, *_):
        self.lib.ClosePrinter(self.handle)


def printer_name() -> str:
    """Принтер из PRINTER_NAME или принтер Windows по умолчанию. Пусто — принтера нет."""
    if config.PRINTER_NAME:
        return config.PRINTER_NAME
    lib, size = _spool(), w.DWORD(0)
    lib.GetDefaultPrinterW(None, ctypes.byref(size))
    if not size.value:
        return ""
    buf = ctypes.create_unicode_buffer(size.value)
    return buf.value if lib.GetDefaultPrinterW(buf, ctypes.byref(size)) else ""


def state() -> State:
    """Можно ли печатать прямо сейчас."""
    if config.PRINT_DRY_RUN:
        return State(True, "ok", "Работает")
    if sys.platform != "win32":
        return State(False, "unsupported", "Печать работает только на компьютере с Windows")
    if not config.find_sumatra():
        return State(False, "setup", "На компьютере точки не установлен SumatraPDF")
    try:
        name = printer_name()
        if not name:
            return State(False, "missing", "На компьютере точки не выбран принтер")
        with _Open(name) as (lib, handle):
            need = w.DWORD(0)
            lib.GetPrinterW(handle, 2, None, 0, ctypes.byref(need))
            buf = ctypes.create_string_buffer(need.value or 1)
            if not lib.GetPrinterW(handle, 2, buf, need.value, ctypes.byref(need)):
                raise ctypes.WinError(ctypes.get_last_error())
            info = ctypes.cast(buf, ctypes.POINTER(_PRINTER_INFO_2)).contents
            return classify(info.Attributes, info.Status)
    except OSError as e:
        log.warning("Не удалось узнать состояние принтера: %s", e)
        return State(False, "missing", "Принтер не найден на компьютере точки")


def classify(attributes: int, status: int) -> State:
    if attributes & ATTR_WORK_OFFLINE:
        status |= 0x80
    for mask, code, text in PRINTER_PROBLEMS:
        if status & mask:
            return State(False, code, text)
    return State(True, "ok", "Работает")


# ------------------ очередь Windows ------------------
def spool_jobs(name: str) -> dict[int, tuple[str, int, int]]:
    """{номер: (документ, флаги состояния, напечатано страниц)}"""
    with _Open(name) as (lib, handle):
        for _ in range(5):  # между двумя вызовами очередь могла вырасти
            need, count = w.DWORD(0), w.DWORD(0)
            lib.EnumJobsW(handle, 0, 1000, 1, None, 0, ctypes.byref(need), ctypes.byref(count))
            if not need.value:
                return {}
            buf = ctypes.create_string_buffer(need.value)
            if lib.EnumJobsW(handle, 0, 1000, 1, buf, need.value, ctypes.byref(need), ctypes.byref(count)):
                rows = ctypes.cast(buf, ctypes.POINTER(_JOB_INFO_1))
                return {
                    rows[i].JobId: (rows[i].pDocument or "", rows[i].Status, rows[i].PagesPrinted)
                    for i in range(count.value)
                }
        raise ctypes.WinError(ctypes.get_last_error())


def control_job(name: str, job_id: int, command: int) -> bool:
    with _Open(name) as (lib, handle):
        return bool(lib.SetJobW(handle, job_id, 0, None, command))


def _find(name: str, document: str, known: set[int]) -> int | None:
    for job_id, (doc, _, _) in spool_jobs(name).items():
        if job_id not in known and document.lower() in doc.lower():
            return job_id
    return None


def remove_from_spool(document: str) -> int:
    """Убирает из очереди Windows задания с этим документом. Возвращает, сколько убрано."""
    if config.PRINT_DRY_RUN or sys.platform != "win32":
        return 0
    name = printer_name()
    if not name:
        return 0
    found = [i for i, (doc, _, _) in spool_jobs(name).items() if Path(doc).name.lower() == document.lower()]
    for i in found:
        _drop(name, i)
    return len(found)


def watch(
    name: str,
    document: str,
    known: set[int],
    sheets: int,
    sender: Callable[[], int | None],
    tick: Callable[[], None] = lambda: None,
) -> None:
    """Ждёт, пока Windows отдаст задание принтеру. Не получилось — убирает его из очереди и бросает PrintError.

    sender() — код завершения программы, которая отправляет файл (None — ещё работает).
    """
    job_id, pages = None, 0
    deadline = time.monotonic() + BASE_TIMEOUT + sheets * SECONDS_PER_SHEET
    problem_since, problem, sent_at = None, "", None
    while True:
        tick()
        code = sender()
        if code not in (None, 0):
            _drop(name, job_id)
            raise PrintError(f"SumatraPDF не смог отправить файл (код {code})")
        if code == 0 and sent_at is None:
            sent_at = time.monotonic()

        if job_id is None:
            job_id = _find(name, document, known)
            if job_id is not None:
                # Без этого Windows сразу забыла бы о готовом задании, и его не отличить от удалённого.
                control_job(name, job_id, CONTROL_RETAIN)
            elif sent_at and time.monotonic() - sent_at > 10:
                raise PrintError("Windows не приняла файл в печать")

        if job_id is not None:
            job = spool_jobs(name).get(job_id)
            if job is None:
                raise PrintError("Печать отменили на компьютере точки")
            _, flags, printed = job
            if flags & (JOB_PRINTED | JOB_COMPLETE) and not flags & (JOB_DELETING | JOB_DELETED):
                _drop(name, job_id)  # иначе документ студента останется в очереди Windows
                return
            if flags & (JOB_DELETING | JOB_DELETED):
                _drop(name, job_id)
                raise PrintError("Печать отменили на компьютере точки")
            if printed > pages:
                pages = printed
                problem_since = None

            current = state()
            if not current.ready:
                problem = current.text
            elif flags & JOB_PAPEROUT:
                problem = "В принтере закончилась бумага"
            elif flags & JOB_OFFLINE:
                problem = "Принтер выключен или не подключён"
            elif flags & (JOB_ERROR | JOB_BLOCKED | JOB_INTERVENTION | JOB_PAUSED):
                problem = "Принтер сообщает об ошибке"
            else:
                problem = ""
            if not problem:
                problem_since = None
            elif problem_since is None:
                problem_since = time.monotonic()
            elif time.monotonic() - problem_since > PROBLEM_TIMEOUT:
                _drop(name, job_id)
                raise PrintError(problem)

        if time.monotonic() > deadline:
            _drop(name, job_id)
            raise PrintError(problem or "Принтер не ответил вовремя")
        time.sleep(POLL)


def _drop(name: str, job_id: int | None) -> None:
    """Убирает задание вместе с документом: готовое — чтобы не хранить файл, сорванное — чтобы не напечаталось потом."""
    if job_id is None:
        return
    control_job(name, job_id, CONTROL_DELETE)
    control_job(name, job_id, CONTROL_RELEASE)  # снимает RETAIN, без этого задание остаётся в очереди
    for _ in range(20):
        if job_id not in spool_jobs(name):
            return
        time.sleep(POLL)
    log.error("Задание %s зависло в очереди Windows, удалите его вручную", job_id)


def print_pdf(pdf: Path, sheets: int, duplex: bool = False, tick: Callable[[], None] = lambda: None) -> None:
    """Печатает файл и возвращается, только когда Windows подтвердила печать."""
    if config.PRINT_DRY_RUN:
        log.info("PRINT_DRY_RUN: %s не отправлен на принтер (%s)", pdf.name, "двусторонне" if duplex else "односторонне")
        return
    current = state()
    if not current.ready:
        raise PrintError(current.text)
    name = printer_name()
    known = set(spool_jobs(name))
    settings = "duplexlong,fit" if duplex else "simplex,fit"
    cmd = [config.find_sumatra(), "-print-to", name, "-print-settings", settings, "-silent", "-exit-when-done", str(pdf)]
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        watch(name, pdf.name, known, sheets, proc.poll, tick)
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
