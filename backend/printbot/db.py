"""SQLite-база, общая для бота, API и очереди печати."""

import sqlite3
import time
from contextlib import contextmanager
from datetime import datetime, timedelta

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id           INTEGER PRIMARY KEY,      -- Telegram user id
    username     TEXT,
    first_name   TEXT,
    last_name    TEXT,
    phone        TEXT,                     -- приходит при первой бесплатной печати
    university   TEXT,
    course       TEXT,
    referrer_id  INTEGER,                  -- кто пригласил
    bonus_sheets INTEGER NOT NULL DEFAULT 0,
    is_blocked   INTEGER NOT NULL DEFAULT 0,
    created_at   INTEGER NOT NULL
);

-- Загруженные файлы (из бота или из мини-аппа). path всегда указывает на PDF.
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

-- Задания на печать. Листы из дневного лимита и бонусные считаются отдельно,
-- чтобы при сбое вернуть их туда, откуда списали.
CREATE TABLE IF NOT EXISTS jobs (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL REFERENCES users(id),
    file_id      INTEGER NOT NULL REFERENCES files(id),
    file_name    TEXT NOT NULL,
    pages        TEXT NOT NULL,            -- выбранные страницы, например "1-3,5"
    page_count   INTEGER NOT NULL,         -- сколько страниц выбрано
    copies       INTEGER NOT NULL,
    sheets       INTEGER NOT NULL,         -- всего листов
    free_sheets  INTEGER NOT NULL,         -- из дневного/недельного лимита
    bonus_used   INTEGER NOT NULL,         -- из бонусных листов
    mode         TEXT NOT NULL DEFAULT 'free',
    status       TEXT NOT NULL,            -- queued | printing | done | failed | cancelled
    error        TEXT,
    created_at   INTEGER NOT NULL,
    finished_at  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_jobs_user ON jobs(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, created_at);

CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT
);
"""

# Колонки, добавленные после первой версии бота: старую базу дополняем.
MIGRATIONS = {
    "users": {
        "referral_rewarded": "INTEGER NOT NULL DEFAULT 0",  # бонус за этого друга уже начислен
        "last_seen_at": "INTEGER",
    },
}

ACTIVE_JOB = ("queued", "printing", "done")


def connect() -> sqlite3.Connection:
    con = sqlite3.connect(config.DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    return con


@contextmanager
def tx():
    """Соединение с транзакцией: commit при успехе, rollback при ошибке."""
    con = connect()
    try:
        with con:
            yield con
    finally:
        con.close()


def init_db() -> None:
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    with tx() as con:
        con.execute("PRAGMA journal_mode=WAL")  # бот, API и очередь пишут одновременно
        con.executescript(SCHEMA)
        for table, cols in MIGRATIONS.items():
            have = {r["name"] for r in con.execute(f"PRAGMA table_info({table})")}
            for name, ddl in cols.items():
                if name not in have:
                    con.execute(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}")


def now() -> int:
    return int(time.time())


# ------------------ пользователи ------------------
def upsert_user(con, tg: dict, referrer_id: int | None = None) -> tuple[sqlite3.Row, bool]:
    """Создаёт или обновляет пользователя по данным Telegram. Возвращает (строка, новый ли)."""
    uid = int(tg["id"])
    row = con.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    if row:
        con.execute(
            "UPDATE users SET username=?, first_name=?, last_name=?, last_seen_at=? WHERE id=?",
            (tg.get("username"), tg.get("first_name"), tg.get("last_name"), now(), uid),
        )
        return con.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone(), False

    if referrer_id == uid or not (
        referrer_id and con.execute("SELECT 1 FROM users WHERE id=?", (referrer_id,)).fetchone()
    ):
        referrer_id = None
    con.execute(
        "INSERT INTO users (id, username, first_name, last_name, referrer_id, created_at, last_seen_at) "
        "VALUES (?,?,?,?,?,?,?)",
        (uid, tg.get("username"), tg.get("first_name"), tg.get("last_name"), referrer_id, now(), now()),
    )
    return con.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone(), True


def save_phone(con, uid: int, phone: str) -> None:
    phone = "+" + "".join(ch for ch in phone if ch.isdigit())
    con.execute("UPDATE users SET phone=? WHERE id=?", (phone, uid))


def is_admin(user) -> bool:
    username = (user["username"] or "").lower()
    return user["id"] in config.ADMIN_IDS or (username and username in config.ADMIN_USERNAMES)


def parse_ref(param: str | None) -> int | None:
    if param and param.startswith("ref_"):
        try:
            return int(param.removeprefix("ref_"))
        except ValueError:
            return None
    return None


# ------------------ время ------------------
def day_start(ts: datetime | None = None) -> datetime:
    ts = ts or datetime.now().astimezone()
    return ts.replace(hour=0, minute=0, second=0, microsecond=0)


def week_start(ts: datetime | None = None) -> datetime:
    d = day_start(ts)
    return d - timedelta(days=d.weekday())


# ------------------ лимиты ------------------
def _free_used_since(con, uid: int, since: datetime) -> int:
    marks = ",".join("?" * len(ACTIVE_JOB))
    row = con.execute(
        f"SELECT COALESCE(SUM(free_sheets),0) s FROM jobs "
        f"WHERE user_id=? AND mode='free' AND status IN ({marks}) AND created_at>=?",
        (uid, *ACTIVE_JOB, int(since.timestamp())),
    ).fetchone()
    return row["s"]


def limits(con, uid: int) -> dict:
    used_day = _free_used_since(con, uid, day_start())
    used_week = _free_used_since(con, uid, week_start())
    day_left = max(0, config.DAY_LIMIT - used_day)
    week_left = max(0, config.WEEK_LIMIT - used_week)
    bonus = con.execute("SELECT bonus_sheets FROM users WHERE id=?", (uid,)).fetchone()["bonus_sheets"]
    free_now = min(day_left, week_left)
    return {
        "today": {"left": free_now, "total": config.DAY_LIMIT, "used": used_day},
        "week": {"left": week_left, "total": config.WEEK_LIMIT, "used": used_week},
        "bonus": bonus,
        "available": free_now + bonus,
    }


def week_chart(con, uid: int) -> list[dict]:
    """Листы по дням текущей недели (пн–вс)."""
    start = week_start()
    marks = ",".join("?" * len(ACTIVE_JOB))
    rows = con.execute(
        f"SELECT created_at, sheets FROM jobs WHERE user_id=? AND status IN ({marks}) AND created_at>=?",
        (uid, *ACTIVE_JOB, int(start.timestamp())),
    ).fetchall()
    days = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"]
    values = [0] * 7
    for r in rows:
        idx = (datetime.fromtimestamp(r["created_at"]).astimezone() - start).days
        if 0 <= idx < 7:
            values[idx] += r["sheets"]
    return [{"day": d, "value": v} for d, v in zip(days, values)]


# ------------------ настройки точки ------------------
def get_setting(con, key: str, default: str | None = None) -> str | None:
    row = con.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return row["value"] if row else default


def set_setting(con, key: str, value: str) -> None:
    con.execute(
        "INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, value),
    )


def is_paused(con) -> bool:
    return get_setting(con, "paused", "0") == "1"
