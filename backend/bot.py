"""
PrintBot — Telegram-бот (часть backend).

Что делает бот в схеме с мини-аппом:
  • /start — регистрирует студента, учитывает приглашение (ref_...) и даёт кнопку «Открыть печать»;
  • принимает PDF/DOCX, пересланные из других чатов, сохраняет их на сервере —
    файл появляется в мини-аппе в блоке «Пришло из чата с ботом»;
  • раз в 10 минут удаляет файлы, которые так и не отправили в печать.

Печать, лимиты, QR и админка — в FastAPI (api/) и агенте у принтера (agent/), не здесь.

Запуск:
  python -m venv .venv
  .venv\\Scripts\\activate          (Windows)   |   source .venv/bin/activate  (Linux/Mac)
  pip install -r requirements.txt
  скопируйте .env.example в .env и впишите BOT_TOKEN
  python bot.py
"""

import asyncio
import logging
import os
import shutil
import sqlite3
import subprocess
import time
from pathlib import Path

from aiogram import Bot, Dispatcher, F
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    Message,
    WebAppInfo,
)
from dotenv import load_dotenv
from pypdf import PdfReader

# ================== НАСТРОЙКИ (из .env) ==================
load_dotenv()

BOT_TOKEN = os.getenv("BOT_TOKEN", "")
WEBAPP_URL = os.getenv("WEBAPP_URL", "https://printbot-app.vercel.app")
ADMIN_IDS = {int(x) for x in os.getenv("ADMIN_IDS", "").replace(" ", "").split(",") if x}

BASE = Path(__file__).resolve().parent
DATA_DIR = Path(os.getenv("DATA_DIR", BASE / "data"))
UPLOADS = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "printbot.db"

MAX_FILE_MB = 20           # больше бот скачать не может (ограничение Telegram)
MAX_PAGES = 100
UPLOAD_TTL_HOURS = 24      # файл, не отправленный в печать, живёт сутки
ALLOWED = {".pdf", ".docx"}
# =========================================================

UPLOADS.mkdir(parents=True, exist_ok=True)
log = logging.getLogger("printbot")
dp = Dispatcher()


# ------------------ база данных ------------------
# Общая база для бота и FastAPI. Пока SQLite, позже можно перейти на PostgreSQL.
def db() -> sqlite3.Connection:
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    return con


def init_db() -> None:
    with db() as con:
        con.execute("PRAGMA journal_mode=WAL")  # бот и API могут писать одновременно
        con.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id           INTEGER PRIMARY KEY,      -- Telegram user id
                username     TEXT,
                first_name   TEXT,
                last_name    TEXT,
                phone        TEXT,                     -- заполняет мини-апп (requestContact)
                university   TEXT,
                course       TEXT,
                referrer_id  INTEGER,                  -- кто пригласил
                bonus_sheets INTEGER NOT NULL DEFAULT 0,
                is_blocked   INTEGER NOT NULL DEFAULT 0,
                created_at   INTEGER NOT NULL
            );

            -- Загруженные файлы (из бота или из мини-аппа).
            -- Сам файл удаляется после печати; запись остаётся для истории.
            CREATE TABLE IF NOT EXISTS files (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id     INTEGER NOT NULL REFERENCES users(id),
                orig_name   TEXT NOT NULL,
                path        TEXT,                      -- NULL после удаления файла
                size_bytes  INTEGER,
                pages       INTEGER,
                source      TEXT NOT NULL,             -- 'bot' | 'app'
                status      TEXT NOT NULL,             -- ready | converting | failed | queued | printed | deleted
                created_at  INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_files_user ON files(user_id, created_at);
            """
        )


def upsert_user(u, referrer_id: int | None = None) -> bool:
    """Создаёт пользователя, если его нет. Возвращает True, если он новый."""
    with db() as con:
        exists = con.execute("SELECT 1 FROM users WHERE id=?", (u.id,)).fetchone()
        if exists:
            con.execute(
                "UPDATE users SET username=?, first_name=?, last_name=? WHERE id=?",
                (u.username, u.first_name, u.last_name, u.id),
            )
            return False
        if referrer_id == u.id:
            referrer_id = None
        con.execute(
            "INSERT INTO users (id, username, first_name, last_name, referrer_id, created_at) "
            "VALUES (?,?,?,?,?,?)",
            (u.id, u.username, u.first_name, u.last_name, referrer_id, int(time.time())),
        )
        return True


def is_blocked(uid: int) -> bool:
    with db() as con:
        row = con.execute("SELECT is_blocked FROM users WHERE id=?", (uid,)).fetchone()
    return bool(row and row["is_blocked"])


def add_file(uid: int, name: str, path: Path, size: int, pages: int | None, status: str) -> int:
    with db() as con:
        cur = con.execute(
            "INSERT INTO files (user_id, orig_name, path, size_bytes, pages, source, status, created_at) "
            "VALUES (?,?,?,?,?, 'bot', ?, ?)",
            (uid, name, str(path), size, pages, status, int(time.time())),
        )
        return cur.lastrowid


def update_file(file_id: int, **fields) -> None:
    cols = ", ".join(f"{k}=?" for k in fields)
    with db() as con:
        con.execute(f"UPDATE files SET {cols} WHERE id=?", (*fields.values(), file_id))


# ------------------ файлы ------------------
def find_soffice() -> str | None:
    """LibreOffice для перевода DOCX в PDF."""
    for cand in (
        shutil.which("soffice"),
        shutil.which("libreoffice"),
        r"C:\Program Files\LibreOffice\program\soffice.exe",
        r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
    ):
        if cand and Path(cand).exists():
            return cand
    return None


def docx_to_pdf(src: Path) -> Path | None:
    soffice = find_soffice()
    if not soffice:
        log.warning("LibreOffice не найден — DOCX не сконвертирован")
        return None
    try:
        subprocess.run(
            [soffice, "--headless", "--convert-to", "pdf", "--outdir", str(src.parent), str(src)],
            capture_output=True,
            timeout=120,
            check=True,
        )
    except (subprocess.SubprocessError, OSError) as e:
        log.warning("Конвертация %s не удалась: %s", src.name, e)
        return None
    pdf = src.with_suffix(".pdf")
    return pdf if pdf.exists() else None


def count_pages(pdf: Path) -> int:
    return len(PdfReader(str(pdf)).pages)


def safe_unlink(path: Path) -> None:
    try:
        path.unlink(missing_ok=True)
    except OSError as e:
        log.warning("Не удалось удалить %s: %s", path, e)


# ------------------ клавиатуры ------------------
def open_app_kb(text: str = "Открыть печать") -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text=text, web_app=WebAppInfo(url=WEBAPP_URL))]]
    )


WELCOME = (
    "Привет! Это бесплатная печать для студентов.\n\n"
    "• До 20 листов в день бесплатно — реклама на обороте листа.\n"
    "• Чистый лист без рекламы — за небольшую плату.\n\n"
    "Откройте приложение, чтобы загрузить файл. Или просто перешлите сюда PDF или DOCX — "
    "он появится в приложении."
)


# ------------------ команды ------------------
@dp.message(CommandStart())
async def cmd_start(message: Message, command: CommandObject):
    referrer_id = None
    if command.args and command.args.startswith("ref_"):
        try:
            referrer_id = int(command.args.removeprefix("ref_"))
        except ValueError:
            referrer_id = None
    is_new = upsert_user(message.from_user, referrer_id)
    if is_new and referrer_id:
        log.info("Новый пользователь %s по приглашению %s", message.from_user.id, referrer_id)
    await message.answer(WELCOME, reply_markup=open_app_kb())


@dp.message(Command("help"))
async def cmd_help(message: Message):
    await message.answer(
        "Как напечатать:\n"
        "1. Откройте приложение кнопкой ниже и загрузите файл (или перешлите его сюда).\n"
        "2. Выберите страницы и режим.\n"
        "3. Подойдите к принтеру и отсканируйте QR на экране.\n\n"
        "Вопросы — в разделе «Помощь» в приложении.",
        reply_markup=open_app_kb(),
    )


@dp.message(Command("myid"))
async def cmd_myid(message: Message):
    await message.answer(f"Ваш Telegram ID: {message.from_user.id}")


# ------------------ приём файла ------------------
@dp.message(F.document)
async def on_document(message: Message, bot: Bot):
    user = message.from_user
    upsert_user(user)
    if is_blocked(user.id):
        await message.answer("Доступ к печати ограничен. Напишите в поддержку.")
        return

    doc = message.document
    name = doc.file_name or "file.pdf"
    ext = Path(name).suffix.lower()

    if ext not in ALLOWED:
        await message.answer("Принимаю только PDF и DOCX.")
        return
    if doc.file_size and doc.file_size > MAX_FILE_MB * 1024 * 1024:
        await message.answer(
            f"Файл больше {MAX_FILE_MB} МБ — через бота его не передать. "
            "Загрузите его прямо в приложении или сожмите.",
            reply_markup=open_app_kb(),
        )
        return

    user_dir = UPLOADS / str(user.id)
    user_dir.mkdir(exist_ok=True)
    raw = user_dir / f"{int(time.time() * 1000)}{ext}"
    await bot.download(doc, destination=raw)

    if ext == ".docx":
        file_id = add_file(user.id, name, raw, doc.file_size or 0, None, "converting")
        status_msg = await message.answer("Переводим DOCX в PDF…")
        pdf = await asyncio.to_thread(docx_to_pdf, raw)
        safe_unlink(raw)
        if not pdf:
            update_file(file_id, status="failed", path=None)
            await status_msg.edit_text("Не получилось открыть DOCX. Сохраните его как PDF и пришлите снова.")
            return
        path = pdf
    else:
        file_id = add_file(user.id, name, raw, doc.file_size or 0, None, "ready")
        path = raw

    try:
        pages = count_pages(path)
    except Exception:
        safe_unlink(path)
        update_file(file_id, status="failed", path=None)
        await message.answer("Не получилось прочитать PDF — возможно, он повреждён или защищён паролем.")
        return

    if pages > MAX_PAGES:
        safe_unlink(path)
        update_file(file_id, status="failed", path=None, pages=pages)
        await message.answer(f"В файле {pages} страниц, а можно не больше {MAX_PAGES}.")
        return

    update_file(file_id, status="ready", path=str(path), pages=pages)
    await message.answer(
        f"«{name}» — {pages} стр. Файл уже в приложении: выберите страницы и режим.",
        reply_markup=open_app_kb("Настроить печать"),
    )


@dp.message(F.photo)
async def on_photo(message: Message):
    await message.answer("Пришлите документ файлом (PDF или DOCX), а не фото.")


@dp.message()
async def on_other(message: Message):
    await message.answer(WELCOME, reply_markup=open_app_kb())


# ------------------ уборка ------------------
async def cleanup_loop():
    """Удаляет файлы, которые не отправили в печать за UPLOAD_TTL_HOURS."""
    while True:
        cutoff = int(time.time()) - UPLOAD_TTL_HOURS * 3600
        with db() as con:
            rows = con.execute(
                "SELECT id, path FROM files WHERE status IN ('ready','failed') AND created_at < ? AND path IS NOT NULL",
                (cutoff,),
            ).fetchall()
            for r in rows:
                safe_unlink(Path(r["path"]))
                con.execute("UPDATE files SET status='deleted', path=NULL WHERE id=?", (r["id"],))
        if rows:
            log.info("Удалено старых файлов: %s", len(rows))
        await asyncio.sleep(600)


# ------------------ запуск ------------------
async def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if not BOT_TOKEN:
        raise SystemExit("Нет BOT_TOKEN. Скопируйте .env.example в .env и впишите токен.")
    if not find_soffice():
        log.warning("LibreOffice не найден — DOCX приниматься не будут, только PDF")

    init_db()
    bot = Bot(BOT_TOKEN)
    # Кнопка меню рядом с полем ввода открывает мини-апп
    await bot.set_chat_menu_button(menu_button=MenuButtonWebApp(text="Печать", web_app=WebAppInfo(url=WEBAPP_URL)))

    asyncio.create_task(cleanup_loop())
    log.info("Бот запущен. Остановить: Ctrl+C")
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())