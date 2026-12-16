"""Программа для компьютера с принтером: забирает задания с сервера и печатает их.

    python agent.py            печатать
    python agent.py --dry-run  проверить связь: задания отмечаются напечатанными без бумаги

Соединение открывает этот компьютер, поэтому настраивать роутер не нужно.
Бот и API здесь не запускаются, они работают на сервере.
"""

import json
import logging
import re
import socket
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

from printbot import config, printer

log = logging.getLogger("printbot.agent")

POLL = 2
TIMEOUT = 20
KEY_RE = re.compile(r"^job_\d+-\d+$")  # ключ становится именем файла
KEEP_RESULTS = 200
LOCK_PORT = 47653  # занят, пока программа работает: вторая копия напечатала бы всё дважды


class ServerError(Exception):
    pass


class Server:
    def __init__(self, url: str, key: str):
        self.url, self.key = url, key

    def _open(self, path: str, body: dict | None = None):
        req = urllib.request.Request(
            f"{self.url}/api/agent{path}",
            data=None if body is None else json.dumps(body).encode(),
            headers={"Authorization": f"Agent {self.key}", "Content-Type": "application/json"},
        )
        try:
            return urllib.request.urlopen(req, timeout=TIMEOUT)
        except urllib.error.HTTPError as e:
            if e.code == 401:
                raise ServerError("сервер не принял ключ: BOT_TOKEN здесь и на сервере должен быть одинаковым") from e
            if e.code == 404:
                raise ServerError("на сервере старая версия программы, обновите её") from e
            raise ServerError(f"сервер ответил {e.code}") from e

    def post(self, path: str, body: dict) -> dict:
        with self._open(path, body) as res:
            return json.load(res)

    def download(self, key: str, to: Path) -> None:
        with self._open(f"/file/{key}") as res:
            data = res.read()
            if len(data) != int(res.headers.get("Content-Length", len(data))):
                raise ServerError("файл скачался не полностью")
        to.write_bytes(data)


class Memory:
    """Что уже напечатано. Хранится на диске, чтобы обрыв связи или перезапуск не дал второй экземпляр."""

    def __init__(self, path: Path):
        self.path = path
        self.printing: str | None = None
        self.results: dict[str, dict] = {}
        if path.exists():
            data = json.loads(path.read_text("utf-8"))
            self.printing, self.results = data["printing"], data["results"]

    def save(self) -> None:
        self.results = dict(list(self.results.items())[-KEEP_RESULTS:])
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"printing": self.printing, "results": self.results}, ensure_ascii=False), "utf-8")
        tmp.replace(self.path)


class Agent:
    def __init__(self, server: Server, folder: Path):
        self.server = server
        folder.mkdir(parents=True, exist_ok=True)
        # Файлы студентов — во временной папке: папка проекта может синхронизироваться с облаком.
        self.files = Path(tempfile.gettempdir()) / "printbot"
        self.files.mkdir(exist_ok=True)
        self.memory = Memory(folder / "state.json")
        self.lock = threading.Lock()
        self.active: str | None = None
        self.pending: list[str] = []  # результаты, о которых сервер ещё не знает
        self._recover()

    def _recover(self) -> None:
        """Прошлый запуск оборвался посреди печати: сколько листов вышло, неизвестно, поэтому сами не повторяем."""
        for pdf in self.files.glob("job_*.pdf"):
            pdf.unlink(missing_ok=True)
        key = self.memory.printing
        if key:
            try:
                printer.remove_from_spool(f"{key}.pdf")
            except OSError as e:
                log.warning("Не удалось проверить очередь Windows: %s", e)
            self._finish(key, False, "Компьютер точки перезапустился во время печати")

    def _finish(self, key: str, ok: bool, error: str = "") -> None:
        with self.lock:
            self.memory.printing = None
            self.memory.results[key] = {"ok": ok, "error": error[:300]}
            self.memory.save()
            self.pending.append(key)
            self.active = None

    def _print(self, job: dict) -> None:
        key, pdf = job["key"], self.files / f"{job['key']}.pdf"
        try:
            try:
                self.server.download(key, pdf)
            except (OSError, ServerError) as e:
                log.warning("Задание %s не скачалось: %s", key, e)
                self.active = None  # печать не начиналась, сервер предложит задание снова
                return
            with self.lock:
                self.memory.printing = key
                self.memory.save()
            log.info("Печатаю %s (%s л.)", key, job["sheets"])
            try:
                printer.print_pdf(pdf, job["sheets"], job["duplex"])
            except Exception as e:
                log.warning("Задание %s не напечатано: %s", key, e)
                self._finish(key, False, str(e) if isinstance(e, printer.PrintError) else "Ошибка на компьютере точки")
            else:
                log.info("Напечатано: %s", key)
                self._finish(key, True)
        except Exception:
            log.exception("Ошибка при печати %s", key)
            self.active = None
        finally:
            pdf.unlink(missing_ok=True)

    def step(self) -> None:
        """Один опрос сервера."""
        while self.pending:
            key = self.pending[0]
            if not self.server.post("/result", {"key": key, **self.memory.results[key]})["accepted"]:
                log.info("Сервер сейчас не ждёт результат %s", key)  # спросит снова — ответим из памяти
            self.pending.pop(0)
        now = printer.state()
        job = self.server.post(
            "/poll",
            {"ready": now.ready, "code": now.code, "text": now.text, "printer": _name(), "active": self.active},
        )["job"]
        if not job or self.active:
            return
        if not KEY_RE.match(job["key"]):
            raise ServerError("непонятное задание")
        if job["key"] in self.memory.results:
            self.pending.append(job["key"])  # уже печатали
            return
        self.active = job["key"]
        threading.Thread(target=self._print, args=(job,), daemon=True).start()

    def run(self) -> None:
        online, problem = None, None
        while True:
            try:
                self.step()
                if online is not True:
                    log.info("Связь с сервером есть, жду задания")
                online = True
                now = printer.state()
                if now.text != problem:
                    problem = now.text
                    log.info("Принтер: %s", problem)
            except (OSError, ServerError, ValueError, KeyError) as e:
                if online is not False:
                    log.warning("Нет связи с сервером: %s. Пробую снова", e)
                online = False
            time.sleep(POLL)


def _name() -> str:
    try:
        return printer.printer_name()
    except OSError:
        return ""


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    config.PRINT_DRY_RUN = "--dry-run" in sys.argv[1:]  # PRINT_DRY_RUN из .env здесь не действует
    url = config.PUBLIC_API_URL
    if not config.AGENT_KEY or not url:
        sys.exit("В backend/.env нужны BOT_TOKEN и PUBLIC_API_URL (адрес сервера)")
    if not url.startswith("https://") and not re.match(r"^http://(127\.0\.0\.1|localhost)(:\d+)?$", url):
        sys.exit("PUBLIC_API_URL должен начинаться с https://")
    guard = socket.socket()
    try:
        guard.bind(("127.0.0.1", LOCK_PORT))
    except OSError:
        sys.exit("Программа уже запущена в другом окне")
    log.info("Сервер: %s, принтер: %s", url, _name() or "не выбран")
    if config.PRINT_DRY_RUN:
        log.warning("Пробный режим: на бумагу ничего не выводится")
    try:
        Agent(Server(url, config.AGENT_KEY), config.DATA_DIR / "agent").run()
    except KeyboardInterrupt:
        log.info("Остановлено")


if __name__ == "__main__":
    main()
