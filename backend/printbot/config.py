"""Все настройки берутся из backend/.env (образец: .env.example)."""

import hashlib
import hmac
import os
import shutil
import sys
from pathlib import Path

from dotenv import load_dotenv

BASE = Path(__file__).resolve().parent.parent
load_dotenv(BASE / ".env")


def _list(name: str, default: str = "") -> list[str]:
    return [x.strip() for x in os.getenv(name, default).split(",") if x.strip()]


def _flag(name: str, default: bool = False) -> bool:
    return os.getenv(name, "1" if default else "0").strip().lower() in {"1", "true", "yes", "on"}


BOT_TOKEN = os.getenv("BOT_TOKEN", "")
WEBAPP_URL = os.getenv("WEBAPP_URL", "")
BOT_USERNAME = os.getenv("BOT_USERNAME", "")  # обычно берётся из Telegram при запуске бота
API_HOST = os.getenv("API_HOST", "127.0.0.1")
API_PORT = int(os.getenv("API_PORT", "8000"))
# Публичный адрес API. Пусто + TUNNEL=quick: main.py поднимет Cloudflare Tunnel и подставит его адрес.
PUBLIC_API_URL = os.getenv("PUBLIC_API_URL", "").rstrip("/")
TUNNEL = os.getenv("TUNNEL", "quick").strip().lower()  # quick | off

# Админы: по Telegram ID и/или по @username (без @, регистр не важен).
ADMIN_IDS = {int(x) for x in _list("ADMIN_IDS") if x.lstrip("-").isdigit()}
ADMIN_USERNAMES = {x.lstrip("@").lower() for x in _list("ADMIN_USERNAMES", "mackasin919")}

DATA_DIR = Path(os.getenv("DATA_DIR", BASE / "data"))
UPLOADS = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "printbot.db"

# ---- лимиты ----
DAY_LIMIT = int(os.getenv("DAY_LIMIT", "20"))
WEEK_LIMIT = int(os.getenv("WEEK_LIMIT", "100"))
REFERRER_BONUS = int(os.getenv("REFERRER_BONUS", "10"))   # тому, кто пригласил
INVITEE_BONUS = int(os.getenv("INVITEE_BONUS", "5"))      # приглашённому другу
MAX_COPIES = 5

# ---- файлы ----
MAX_FILE_MB = 20
MAX_PAGES = 100
UPLOAD_TTL_HOURS = 24
# Всё, кроме PDF, переводится в PDF. Картинки — через Pillow, остальное — через LibreOffice.
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tif", ".tiff"}
OFFICE_EXT = {".doc", ".docx", ".odt", ".rtf", ".txt", ".ppt", ".pptx", ".odp", ".xls", ".xlsx", ".ods"}
ALLOWED_EXT = {".pdf"} | IMAGE_EXT | OFFICE_EXT

# ---- платная печать ----
# Выключена. Чтобы включить: PAID_PRINTING=1 здесь и PAID_PRINTING = true в мини-аппе
# (printbot-app/src/config/features.js), плюс подключить оплату.
PAID_PRINTING = _flag("PAID_PRINTING", False)
PRICE_PER_PAGE = int(os.getenv("PRICE_PER_PAGE", "25"))

# ---- точка и принтер ----
POINT_NAME = os.getenv("POINT_NAME", "Тестовая точка")
POINT_LOCATION = os.getenv("POINT_LOCATION", "")
POINT_HOURS = os.getenv("POINT_HOURS", "")
PRINTER_NAME = os.getenv("PRINTER_NAME", "")          # пусто = принтер Windows по умолчанию
# PRINT_DRY_RUN=1 — ничего не печатать, только отмечать задания выполненными (для проверки).
# Принтер подключён к другому компьютеру, там запущен agent.py. На сервере с Linux включено само.
REMOTE_PRINTER = _flag("REMOTE_PRINTER", sys.platform != "win32")
# С agent.py пробный режим включается у него (--dry-run), иначе сервер писал бы «Готово», ничего не печатая.
PRINT_DRY_RUN = _flag("PRINT_DRY_RUN", False) and not REMOTE_PRINTER
# Общий ключ сервера и agent.py. Отдельно задавать не нужно: получается из BOT_TOKEN, он есть в обоих .env.
AGENT_KEY = os.getenv("PRINTER_AGENT_KEY", "").strip() or (
    hmac.new(BOT_TOKEN.encode(), b"printbot-agent", hashlib.sha256).hexdigest() if BOT_TOKEN else ""
)


def webapp_url() -> str:
    """Ссылка на мини-апп для кнопок бота. Адрес API передаётся в ?api=, чтобы не менять настройки Vercel."""
    if not WEBAPP_URL:
        return ""
    if not PUBLIC_API_URL:
        return WEBAPP_URL
    from urllib.parse import quote

    sep = "&" if "?" in WEBAPP_URL else "?"
    return f"{WEBAPP_URL}{sep}api={quote(PUBLIC_API_URL, safe='')}"


def find_soffice() -> str | None:
    """LibreOffice: переводит DOCX, PPTX, XLSX и т.п. в PDF."""
    for cand in (
        os.getenv("SOFFICE_PATH"),
        shutil.which("soffice"),
        shutil.which("libreoffice"),
        r"C:\Program Files\LibreOffice\program\soffice.exe",
        r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
        "/Applications/LibreOffice.app/Contents/MacOS/soffice",
    ):
        if cand and Path(cand).exists():
            return cand
    return None


def find_sumatra() -> str | None:
    """SumatraPDF: тихо печатает PDF на принтер Windows."""
    local = os.getenv("LOCALAPPDATA", "")
    for cand in (
        os.getenv("SUMATRA_PATH"),
        shutil.which("SumatraPDF"),
        str(Path(local) / "SumatraPDF" / "SumatraPDF.exe") if local else None,
        r"C:\Program Files\SumatraPDF\SumatraPDF.exe",
        r"C:\Program Files (x86)\SumatraPDF\SumatraPDF.exe",
    ):
        if cand and Path(cand).exists():
            return cand
    return None


UPLOADS.mkdir(parents=True, exist_ok=True)
