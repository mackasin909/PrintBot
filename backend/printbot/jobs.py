"""Задания на печать: создание со списанием лимита, выполнение, возврат листов, бонус за друга."""

import asyncio
import logging
import time
from pathlib import Path
from typing import Awaitable, Callable

from . import ads, config, db, printer, remote
from .convert import ConvertError, extract_pages, pages_to_text, parse_pages

log = logging.getLogger("printbot.jobs")

# Чем печатаем: принтер этого компьютера или agent.py на компьютере с принтером.
device = remote if config.REMOTE_PRINTER else printer

# Куда слать уведомления в Telegram: notify(user_id, text). Подставляет main.py, когда запущен бот.
Notify = Callable[[int, str], Awaitable[None]]
_notify: Notify | None = None


def set_notifier(fn: Notify | None) -> None:
    global _notify
    _notify = fn


async def notify(uid: int, text: str) -> None:
    if _notify:
        try:
            await _notify(uid, text)
        except Exception as e:  # пользователь мог заблокировать бота — это не ошибка печати
            log.info("Не удалось отправить сообщение %s: %s", uid, e)


class JobError(Exception):
    """code — для мини-аппа, message — текст для пользователя."""

    def __init__(self, code: str, message: str, status: int = 400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def sheets_for(page_count: int, copies: int) -> int:
    # Пока только односторонняя печать: один лист на страницу.
    return page_count * copies


def create_job(uid: int, file_id: int, pages: list[int], copies: int, mode: str = "free") -> int:
    if mode != "free" and not config.PAID_PRINTING:
        raise JobError("paid_disabled", "Платная печать пока недоступна.")
    if not 1 <= copies <= config.MAX_COPIES:
        raise JobError("bad_copies", f"Можно от 1 до {config.MAX_COPIES} копий.")
    ready = device.state()
    if not ready.ready:
        raise JobError("printer", f"{ready.text}. Листы не списаны, попробуйте позже.", 503)

    with db.tx() as con:
        con.execute("BEGIN IMMEDIATE")  # два нажатия подряд не спишут лимит дважды
        user = con.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
        if user["is_blocked"]:
            raise JobError("blocked", "Доступ к печати ограничен. Напишите в поддержку.", 403)
        if db.is_paused(con):
            raise JobError("paused", "Точка на паузе. Попробуйте чуть позже.", 503)
        if mode == "free" and not user["phone"]:
            raise JobError("phone_required", "Для бесплатной печати нужен номер телефона.", 428)

        f = con.execute("SELECT * FROM files WHERE id=? AND user_id=?", (file_id, uid)).fetchone()
        if not f or f["status"] != "ready" or not f["path"] or not Path(f["path"]).exists():
            raise JobError("file_gone", "Файл не найден. Загрузите его снова.", 404)
        try:
            pages = parse_pages(pages, f["pages"])
        except ConvertError as e:
            raise JobError("bad_pages", str(e)) from e

        sheets = sheets_for(len(pages), copies)
        free_sheets = bonus_used = 0
        if mode == "free":
            lim = db.limits(con, uid)
            if sheets > lim["available"]:
                raise JobError(
                    "limit",
                    f"Не хватает лимита: нужно {sheets} листов, доступно {lim['available']}.",
                    409,
                )
            free_sheets = min(sheets, lim["today"]["left"])
            bonus_used = sheets - free_sheets
            if bonus_used:
                con.execute("UPDATE users SET bonus_sheets=bonus_sheets-? WHERE id=?", (bonus_used, uid))

        cur = con.execute(
            "INSERT INTO jobs (user_id, file_id, file_name, pages, page_count, copies, sheets, free_sheets, "
            "bonus_used, mode, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,'queued',?)",
            (uid, file_id, f["orig_name"], pages_to_text(pages), len(pages), copies, sheets,
             free_sheets, bonus_used, mode, db.now()),
        )
        con.execute("UPDATE files SET status='queued' WHERE id=?", (file_id,))
        return cur.lastrowid


def cancel_job(uid: int, job_id: int) -> None:
    with db.tx() as con:
        job = con.execute("SELECT * FROM jobs WHERE id=? AND user_id=?", (job_id, uid)).fetchone()
        if not job:
            raise JobError("not_found", "Задание не найдено.", 404)
        if job["status"] != "queued":
            raise JobError("too_late", "Задание уже печатается, отменить нельзя.", 409)
        _refund(con, job, "cancelled", None)
        con.execute("UPDATE files SET status='ready' WHERE id=?", (job["file_id"],))


def _refund(con, job, status: str, error: str | None) -> None:
    """Задание не напечатано: листы из лимита перестают считаться сами, бонусные возвращаем."""
    con.execute(
        "UPDATE jobs SET status=?, error=?, finished_at=? WHERE id=?", (status, error, db.now(), job["id"])
    )
    if job["bonus_used"]:
        con.execute("UPDATE users SET bonus_sheets=bonus_sheets+? WHERE id=?", (job["bonus_used"], job["user_id"]))


def _delete_file(con, file_id: int) -> None:
    row = con.execute("SELECT path FROM files WHERE id=?", (file_id,)).fetchone()
    if row and row["path"]:
        Path(row["path"]).unlink(missing_ok=True)
    con.execute("UPDATE files SET status='printed', path=NULL WHERE id=?", (file_id,))


def _credit_referral(con, uid: int) -> int | None:
    """Первая успешная печать приглашённого: бонус ему и тому, кто пригласил. Возвращает id пригласившего."""
    user = con.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    if not user["referrer_id"] or user["referral_rewarded"]:
        return None
    con.execute(
        "UPDATE users SET referral_rewarded=1, bonus_sheets=bonus_sheets+? WHERE id=?", (config.INVITEE_BONUS, uid)
    )
    con.execute(
        "UPDATE users SET bonus_sheets=bonus_sheets+? WHERE id=?", (config.REFERRER_BONUS, user["referrer_id"])
    )
    return user["referrer_id"]


# ------------------ печать ------------------
def _take_next():
    with db.tx() as con:
        con.execute("BEGIN IMMEDIATE")
        if db.is_paused(con):
            return None
        job = con.execute("SELECT * FROM jobs WHERE status='queued' ORDER BY id LIMIT 1").fetchone()
        if job:
            con.execute("UPDATE jobs SET status='printing' WHERE id=?", (job["id"],))
        return job


async def _run_one(job) -> None:
    with db.tx() as con:
        f = con.execute("SELECT path FROM files WHERE id=?", (job["file_id"],)).fetchone()
        # Реклама на оборот — только в бесплатном режиме и когда она включена в админке.
        used = ads.plan(con, job["sheets"]) if job["mode"] == "free" and db.ads_enabled(con) else None
    src = Path(f["path"]) if f and f["path"] else None
    out = config.UPLOADS / _print_name(job)
    try:
        if not src or not src.exists():
            raise RuntimeError("Файл пропал с диска")
        pages = [int(x) for part in job["pages"].split(",") for x in _expand(part)]
        backs = ads.backs_for(used, job["sheets"]) if used is not None else None
        await asyncio.to_thread(extract_pages, src, pages, job["copies"], out, backs)
        await asyncio.to_thread(device.print_pdf, out, job["sheets"], backs is not None, beat)
    except remote.NotStarted as e:
        log.info("Задание %s вернулось в очередь: %s", job["id"], e)
        with db.tx() as con:
            con.execute("UPDATE jobs SET status='queued' WHERE id=?", (job["id"],))
        return
    except Exception as e:
        log.warning("Задание %s не напечатано: %s", job["id"], e)
        with db.tx() as con:
            _refund(con, job, "failed", str(e))
            con.execute("UPDATE files SET status='ready' WHERE id=?", (job["file_id"],))
        reason = f" {e}." if isinstance(e, printer.PrintError) else ""
        await notify(
            job["user_id"],
            f"«{job['file_name']}» не напечатался.{reason} Листы вернулись в лимит, файл остался в приложении.",
        )
        return
    finally:
        out.unlink(missing_ok=True)

    with db.tx() as con:
        con.execute("UPDATE jobs SET status='done', finished_at=? WHERE id=?", (db.now(), job["id"]))
        if used:
            ads.commit(con, job["id"], used)
        _delete_file(con, job["file_id"])
        referrer = _credit_referral(con, job["user_id"])
        friend = con.execute("SELECT first_name FROM users WHERE id=?", (job["user_id"],)).fetchone()
    log.info("Задание %s напечатано (%s листов)", job["id"], job["sheets"])
    await notify(job["user_id"], f"Готово: «{job['file_name']}», {job['sheets']} л. Заберите листы у принтера.")
    if referrer:
        await notify(job["user_id"], f"+{config.INVITEE_BONUS} бонусных листов за регистрацию по приглашению.")
        await notify(
            referrer,
            f"{friend['first_name'] or 'Друг'} напечатал первый файл. Вам +{config.REFERRER_BONUS} бонусных листов!",
        )


def _print_name(job) -> str:
    """Имя файла для печати. По нему же agent.py узнаёт повтор, поэтому номера мало: в новой базе они начнутся с 1."""
    return f"job_{job['id']}-{job['created_at']}.pdf"


def _expand(part: str) -> list[int]:
    if "-" in part:
        a, b = part.split("-")
        return list(range(int(a), int(b) + 1))
    return [int(part)]


heartbeat = {"at": 0.0}  # когда очередь последний раз проверяла задания (для статуса «онлайн»)


def beat() -> None:
    heartbeat["at"] = time.time()


async def print_loop() -> None:
    """Берёт задания по одному и печатает. Задания, зависшие при прошлом запуске, возвращает в очередь."""
    with db.tx() as con:
        stuck = con.execute("SELECT id, created_at FROM jobs WHERE status='printing'").fetchall()
        for job in stuck:  # старая копия в очереди Windows напечаталась бы вторым экземпляром
            try:
                device.remove_from_spool(_print_name(job))
            except OSError as e:
                log.warning("Не удалось проверить очередь Windows: %s", e)
        con.execute("UPDATE jobs SET status='queued' WHERE status='printing'")
    while True:
        beat()
        try:
            # Принтер выключен — задания ждут в нашей очереди, студент может их отменить.
            if not (await asyncio.to_thread(device.state)).ready:
                await asyncio.sleep(2)
                continue
            job = await asyncio.to_thread(_take_next)
            if job:
                await _run_one(job)
                continue
        except Exception:
            log.exception("Ошибка в очереди печати")
        await asyncio.sleep(2)


async def cleanup_loop() -> None:
    """Удаляет файлы, которые так и не отправили в печать за UPLOAD_TTL_HOURS."""
    while True:
        cutoff = db.now() - config.UPLOAD_TTL_HOURS * 3600
        try:
            with db.tx() as con:
                rows = con.execute(
                    "SELECT id, path FROM files WHERE status IN ('ready','failed') AND created_at<? "
                    "AND path IS NOT NULL",
                    (cutoff,),
                ).fetchall()
                for r in rows:
                    Path(r["path"]).unlink(missing_ok=True)
                    con.execute("UPDATE files SET status='deleted', path=NULL WHERE id=?", (r["id"],))
            if rows:
                log.info("Удалено старых файлов: %s", len(rows))
        except Exception:
            log.exception("Ошибка при уборке файлов")
        await asyncio.sleep(600)
