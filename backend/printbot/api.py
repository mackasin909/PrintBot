"""HTTP API для мини-аппа. Каждый запрос подписан Telegram: заголовок Authorization: tma <initData>."""

import asyncio
import logging
import time
from datetime import datetime, timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import auth, config, db
from . import jobs
from .convert import ConvertError, check_extension, process_upload
from .jobs import JobError, cancel_job, create_job

log = logging.getLogger("printbot.api")

state = {"bot_username": None}  # main.py подставляет имя бота после запуска

app = FastAPI(title="PrintBot API", docs_url=None, redoc_url=None)
# Авторизация не через cookie, а через подписанный заголовок, поэтому любой origin безопасен.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=3600,
)
api = APIRouter(prefix="/api")


@app.exception_handler(JobError)
async def _job_error(_: Request, e: JobError):
    return JSONResponse({"code": e.code, "message": e.message}, status_code=e.status)


@app.exception_handler(ConvertError)
async def _convert_error(_: Request, e: ConvertError):
    return JSONResponse({"code": "convert", "message": str(e)}, status_code=422)


def fail(status: int, code: str, message: str):
    raise HTTPException(status, {"code": code, "message": message})


@app.exception_handler(HTTPException)
async def _http_error(_: Request, e: HTTPException):
    body = e.detail if isinstance(e.detail, dict) else {"code": "error", "message": str(e.detail)}
    return JSONResponse(body, status_code=e.status_code)


# ------------------ пользователь ------------------
def current_user(authorization: str | None = Header(None)):
    try:
        data = auth.user_from_header(authorization)
    except auth.AuthError as e:
        fail(401, "auth", str(e))
    with db.tx() as con:
        user, _ = db.upsert_user(con, data["user"], db.parse_ref(data.get("start_param")))
    return user


def admin_user(user=Depends(current_user)):
    if not db.is_admin(user):
        fail(403, "forbidden", "Только для админов")
    return user


def initials(first: str | None, last: str | None, username: str | None = None) -> str:
    letters = "".join(p[0] for p in (first, last) if p)
    return (letters or (username or "?")[0]).upper()


def short_name(u) -> str:
    """«Данияр К.» — для списка друзей."""
    if u["first_name"]:
        return f"{u['first_name']} {u['last_name'][0]}." if u["last_name"] else u["first_name"]
    return f"@{u['username']}" if u["username"] else "Друг"


def display_name(u) -> str:
    name = " ".join(p for p in (u["first_name"], u["last_name"]) if p)
    return name or (f"@{u['username']}" if u["username"] else f"ID {u['id']}")


def fmt_time(ts: int) -> str:
    d = datetime.fromtimestamp(ts).astimezone()
    today = db.day_start()
    if d >= today:
        day = "Сегодня"
    elif d >= today - timedelta(days=1):
        day = "Вчера"
    else:
        months = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"]
        day = f"{d.day} {months[d.month - 1]}"
    return f"{day}, {d:%H:%M}"


def sheets_word(n: int) -> str:
    if n % 10 == 1 and n % 100 != 11:
        return f"{n} лист"
    if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
        return f"{n} листа"
    return f"{n} листов"


def job_out(j) -> dict:
    status = {"done": "done", "cancelled": "cancelled", "failed": "error"}.get(j["status"], j["status"])
    return {
        "id": j["id"],
        "name": j["file_name"],
        "date": fmt_time(j["created_at"]),
        "sheets": sheets_word(j["sheets"]),
        "sheetCount": j["sheets"],
        "pages": j["pages"],
        "copies": j["copies"],
        "mode": j["mode"],
        "price": 0,
        "status": status,
        "note": "листы вернули" if j["status"] in ("failed", "cancelled") and j["sheets"] else None,
    }


def file_out(f) -> dict:
    return {
        "id": f["id"],
        "name": f["orig_name"],
        "pages": f["pages"],
        "size": f["size_bytes"],
        "source": f["source"],
        "status": f["status"],
        "date": fmt_time(f["created_at"]),
    }


def referral_link(uid: int) -> str | None:
    name = state["bot_username"] or config.BOT_USERNAME
    return f"https://t.me/{name}?start=ref_{uid}" if name else None


@api.get("/health")
def health():
    return {"ok": True}


@api.get("/me")
def me(user=Depends(current_user)):
    uid = user["id"]
    with db.tx() as con:
        lim = db.limits(con, uid)
        recent = con.execute("SELECT * FROM jobs WHERE user_id=? ORDER BY id DESC LIMIT 2", (uid,)).fetchall()
        paused = db.is_paused(con)
        queue = con.execute("SELECT COUNT(*) c FROM jobs WHERE status IN ('queued','printing')").fetchone()["c"]
    return {
        "user": {
            "id": uid,
            "firstName": user["first_name"] or user["username"] or "",
            "fullName": display_name(user),
            "initials": initials(user["first_name"], user["last_name"], user["username"]),
            "username": user["username"],
            "hasPhone": bool(user["phone"]),
            "university": user["university"],
            "course": user["course"],
            "isAdmin": db.is_admin(user),
            "isBlocked": bool(user["is_blocked"]),
        },
        "limits": lim,
        "recent": [job_out(j) for j in recent],
        "point": {"name": config.POINT_NAME, "paused": paused, "queue": queue, "online": printer_online()},
        "features": {"paidPrinting": config.PAID_PRINTING},
    }


class Profile(BaseModel):
    university: str | None = Field(None, max_length=80)
    course: str | None = Field(None, max_length=40)


@api.put("/me/profile")
def save_profile(body: Profile, user=Depends(current_user)):
    with db.tx() as con:
        con.execute("UPDATE users SET university=?, course=? WHERE id=?", (body.university, body.course, user["id"]))
    return {"ok": True}


class PhoneBody(BaseModel):
    response: str = Field(..., max_length=4096)


@api.post("/me/phone")
def save_phone(body: PhoneBody, user=Depends(current_user)):
    """Ответ Telegram.WebApp.requestContact — подписан так же, как initData."""
    try:
        data = auth.verify(body.response, max_age=600)
    except auth.AuthError as e:
        fail(400, "phone", str(e))
    contact = data.get("contact") or {}
    if int(contact.get("user_id", 0)) != user["id"] or not contact.get("phone_number"):
        fail(400, "phone", "Это не ваш номер")
    save_user_phone(user["id"], contact["phone_number"])
    return {"ok": True}


def save_user_phone(uid: int, phone: str) -> None:
    with db.tx() as con:
        db.save_phone(con, uid, phone)


# ------------------ лимиты ------------------
@api.get("/limits")
def get_limits(user=Depends(current_user)):
    with db.tx() as con:
        return {
            **db.limits(con, user["id"]),
            "chart": db.week_chart(con, user["id"]),
            "rules": {
                "day": config.DAY_LIMIT,
                "week": config.WEEK_LIMIT,
                "maxMb": config.MAX_FILE_MB,
                "maxPages": config.MAX_PAGES,
            },
        }


# ------------------ файлы ------------------
@api.get("/files")
def list_files(user=Depends(current_user)):
    with db.tx() as con:
        rows = con.execute(
            "SELECT * FROM files WHERE user_id=? AND status='ready' AND path IS NOT NULL ORDER BY id DESC LIMIT 20",
            (user["id"],),
        ).fetchall()
    return {"files": [file_out(f) for f in rows if Path(f["path"]).exists()]}


@api.post("/files")
async def upload_file(file: UploadFile = File(...), user=Depends(current_user)):
    if user["is_blocked"]:
        fail(403, "blocked", "Доступ к печати ограничен. Напишите в поддержку.")
    name = Path(file.filename or "file").name[:150]
    ext = Path(name).suffix.lower()
    check_extension(name)

    user_dir = config.UPLOADS / str(user["id"])
    user_dir.mkdir(parents=True, exist_ok=True)
    raw = user_dir / f"{time.time_ns()}{ext}"
    limit = config.MAX_FILE_MB * 1024 * 1024
    size = 0
    with open(raw, "wb") as out:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > limit:
                out.close()
                raw.unlink(missing_ok=True)
                fail(413, "too_big", f"Файл больше {config.MAX_FILE_MB} МБ. Сожмите его и загрузите снова.")
            out.write(chunk)
    if size == 0:
        raw.unlink(missing_ok=True)
        fail(400, "empty", "Файл пустой.")

    pdf, pages = await asyncio.to_thread(process_upload, raw, name)
    with db.tx() as con:
        cur = con.execute(
            "INSERT INTO files (user_id, orig_name, path, size_bytes, pages, source, status, created_at) "
            "VALUES (?,?,?,?,?,'app','ready',?)",
            (user["id"], name, str(pdf), size, pages, db.now()),
        )
        row = con.execute("SELECT * FROM files WHERE id=?", (cur.lastrowid,)).fetchone()
    return file_out(row)


def _own_file(con, uid: int, file_id: int):
    f = con.execute("SELECT * FROM files WHERE id=? AND user_id=?", (file_id, uid)).fetchone()
    if not f:
        fail(404, "not_found", "Файл не найден")
    return f


@api.get("/files/{file_id}")
def get_file(file_id: int, user=Depends(current_user)):
    with db.tx() as con:
        f = _own_file(con, user["id"], file_id)
    return file_out(f)


@api.delete("/files/{file_id}")
def delete_file(file_id: int, user=Depends(current_user)):
    with db.tx() as con:
        f = _own_file(con, user["id"], file_id)
        if f["status"] == "queued":
            fail(409, "queued", "Файл уже в очереди на печать")
        if f["path"]:
            Path(f["path"]).unlink(missing_ok=True)
        con.execute("UPDATE files SET status='deleted', path=NULL WHERE id=?", (file_id,))
    return {"ok": True}


# ------------------ печать ------------------
class JobBody(BaseModel):
    file_id: int
    pages: list[int] = Field(..., min_length=1, max_length=config.MAX_PAGES)
    copies: int = 1
    mode: str = "free"


@api.post("/jobs")
def new_job(body: JobBody, user=Depends(current_user)):
    job_id = create_job(user["id"], body.file_id, body.pages, body.copies, body.mode)
    return get_job(job_id, user)


@api.get("/jobs/{job_id}")
def get_job(job_id: int, user=Depends(current_user)):
    with db.tx() as con:
        j = con.execute("SELECT * FROM jobs WHERE id=? AND user_id=?", (job_id, user["id"])).fetchone()
        if not j:
            fail(404, "not_found", "Задание не найдено")
        ahead = con.execute(
            "SELECT COUNT(*) c FROM jobs WHERE status IN ('queued','printing') AND id<?", (job_id,)
        ).fetchone()["c"]
        paused = db.is_paused(con)
    return {**job_out(j), "rawStatus": j["status"], "ahead": ahead, "paused": paused, "error": j["error"]}


@api.post("/jobs/{job_id}/cancel")
def cancel(job_id: int, user=Depends(current_user)):
    cancel_job(user["id"], job_id)
    return {"ok": True}


@api.get("/history")
def history(user=Depends(current_user)):
    with db.tx() as con:
        rows = con.execute(
            "SELECT * FROM jobs WHERE user_id=? ORDER BY id DESC LIMIT 100", (user["id"],)
        ).fetchall()
    return {"items": [job_out(j) for j in rows]}


# ------------------ друзья ------------------
@api.get("/friends")
def friends(user=Depends(current_user)):
    with db.tx() as con:
        rows = con.execute(
            "SELECT id, first_name, last_name, username, referral_rewarded FROM users "
            "WHERE referrer_id=? ORDER BY created_at DESC",
            (user["id"],),
        ).fetchall()
    printed = sum(1 for r in rows if r["referral_rewarded"])
    tones = ["indigo", "pink", "gray"]
    return {
        "link": referral_link(user["id"]),
        "referrerBonus": config.REFERRER_BONUS,
        "inviteeBonus": config.INVITEE_BONUS,
        "invited": len(rows),
        "printed": printed,
        "earned": printed * config.REFERRER_BONUS,
        "friends": [
            {
                "id": r["id"],
                "name": short_name(r),
                "initials": initials(r["first_name"], r["last_name"], r["username"]),
                "tone": tones[i % len(tones)],
                "credited": bool(r["referral_rewarded"]),
                "status": f"+{config.REFERRER_BONUS} начислено" if r["referral_rewarded"] else "ждём первую печать",
            }
            for i, r in enumerate(rows)
        ],
    }


# ------------------ точка ------------------
def printer_online() -> bool:
    """Очередь печати жива, если отметилась за последнюю минуту."""
    return time.time() - jobs.heartbeat["at"] < 60


@api.get("/point")
def point(user=Depends(current_user)):
    since = int(db.day_start().timestamp())
    with db.tx() as con:
        queue = con.execute("SELECT COUNT(*) c FROM jobs WHERE status IN ('queued','printing')").fetchone()["c"]
        today = con.execute(
            "SELECT COALESCE(SUM(sheets),0) s, COUNT(DISTINCT user_id) u FROM jobs WHERE status='done' AND created_at>=?",
            (since,),
        ).fetchone()
        paused = db.is_paused(con)
        last_error = con.execute(
            "SELECT error, finished_at FROM jobs WHERE status='failed' AND created_at>=? ORDER BY id DESC LIMIT 1",
            (since,),
        ).fetchone()
    return {
        "name": config.POINT_NAME,
        "location": config.POINT_LOCATION,
        "hours": config.POINT_HOURS,
        "online": printer_online() and not paused,
        "paused": paused,
        "queue": queue,
        "waitMinutes": max(1, queue) if queue else 0,
        "printedToday": {"sheets": today["s"], "students": today["u"]},
        "lastError": last_error["error"] if last_error else None,
        "dryRun": config.PRINT_DRY_RUN,
    }


# ------------------ админка ------------------
PERIODS = {"today": 0, "week": 6, "month": 29}


@api.get("/admin/overview")
def admin_overview(period: str = "today", _=Depends(admin_user)):
    days = PERIODS.get(period, 0)
    since = int((db.day_start() - timedelta(days=days)).timestamp())
    with db.tx() as con:
        printed = con.execute(
            "SELECT COALESCE(SUM(sheets),0) s, COUNT(*) j, COUNT(DISTINCT user_id) u FROM jobs "
            "WHERE status='done' AND created_at>=?",
            (since,),
        ).fetchone()
        new_users = con.execute("SELECT COUNT(*) c FROM users WHERE created_at>=?", (since,)).fetchone()["c"]
        total_users = con.execute("SELECT COUNT(*) c FROM users").fetchone()["c"]
        errors = con.execute(
            "SELECT j.finished_at, j.error, j.file_name, u.first_name FROM jobs j JOIN users u ON u.id=j.user_id "
            "WHERE j.status='failed' AND j.created_at>=? ORDER BY j.id DESC LIMIT 10",
            (since,),
        ).fetchall()
        queue = con.execute("SELECT COUNT(*) c FROM jobs WHERE status IN ('queued','printing')").fetchone()["c"]
        paused = db.is_paused(con)
    return {
        "point": config.POINT_NAME,
        "stats": [
            {"label": "Напечатано листов", "value": printed["s"]},
            {"label": "Студентов печатали", "value": printed["u"]},
            {"label": "Заданий выполнено", "value": printed["j"]},
            {"label": "Новых пользователей", "value": f"{new_users} / {total_users}"},
        ],
        "printer": {
            "online": printer_online(),
            "paused": paused,
            "queue": queue,
            "dryRun": config.PRINT_DRY_RUN,
            "printerName": config.PRINTER_NAME or "принтер Windows по умолчанию",
        },
        "errors": [
            {
                "time": datetime.fromtimestamp(e["finished_at"] or since).astimezone().strftime("%d.%m %H:%M"),
                "text": f"{e['file_name']} ({e['first_name'] or 'без имени'}): {e['error'] or 'ошибка'}",
            }
            for e in errors
        ],
    }


class PauseBody(BaseModel):
    paused: bool


@api.post("/admin/pause")
def admin_pause(body: PauseBody, _=Depends(admin_user)):
    with db.tx() as con:
        db.set_setting(con, "paused", "1" if body.paused else "0")
    return {"paused": body.paused}


@api.get("/admin/users")
def admin_users(q: str = "", filter: str = "all", _=Depends(admin_user)):
    week_ago = int((db.day_start() - timedelta(days=6)).timestamp())
    with db.tx() as con:
        rows = con.execute(
            """
            SELECT u.*,
                   (SELECT COALESCE(SUM(sheets),0) FROM jobs WHERE user_id=u.id AND status='done') AS total,
                   (SELECT COALESCE(SUM(sheets),0) FROM jobs WHERE user_id=u.id AND status IN ('queued','printing','done')
                        AND created_at>=?) AS today,
                   (SELECT COUNT(*) FROM users p WHERE p.phone IS NOT NULL AND p.phone=u.phone) AS same_phone
            FROM users u ORDER BY COALESCE(u.last_seen_at, u.created_at) DESC LIMIT 500
            """,
            (int(db.day_start().timestamp()),),
        ).fetchall()
        # Сколько дней за неделю человек выбирал дневной лимит целиком.
        maxed = {
            r["user_id"]: r["days"]
            for r in con.execute(
                """
                SELECT user_id, COUNT(*) days FROM (
                    SELECT user_id, date(created_at, 'unixepoch', 'localtime') d, SUM(free_sheets) s FROM jobs
                    WHERE status IN ('queued','printing','done') AND created_at>=? GROUP BY user_id, d
                ) WHERE s>=? GROUP BY user_id
                """,
                (week_ago, config.DAY_LIMIT),
            )
        }

    items = []
    needle = q.strip().lower().lstrip("@")
    for u in rows:
        notes = []
        if u["same_phone"] > 1:
            notes.append(f"{u['same_phone']} аккаунта с одного номера телефона.")
        if maxed.get(u["id"], 0) >= 3:
            notes.append(f"Выбирает дневной лимит целиком: {maxed[u['id']]} дн. за неделю.")
        flag = "blocked" if u["is_blocked"] else ("suspicious" if notes else None)
        if filter == "blocked" and not u["is_blocked"]:
            continue
        if filter == "suspicious" and not notes:
            continue
        name = display_name(u)
        hay = f"{name} {u['username'] or ''} {u['phone'] or ''} {u['id']}".lower()
        if needle and needle not in hay:
            continue
        meta = [f"@{u['username']}" if u["username"] else f"ID {u['id']}"]
        meta.append(f"сегодня {u['today']}")
        meta.append(f"всего {sheets_word(u['total'])}")
        if u["phone"]:
            meta.append(u["phone"])
        items.append(
            {
                "id": u["id"],
                "name": name,
                "initials": initials(u["first_name"], u["last_name"], u["username"]),
                "meta": " · ".join(meta),
                "flag": flag,
                "note": " ".join(notes) or None,
                "blocked": bool(u["is_blocked"]),
                "isAdmin": db.is_admin(u),
            }
        )
    return {"users": items}


class BlockBody(BaseModel):
    blocked: bool


@api.post("/admin/users/{uid}/block")
def admin_block(uid: int, body: BlockBody, admin=Depends(admin_user)):
    if uid == admin["id"]:
        fail(400, "self", "Нельзя заблокировать себя")
    with db.tx() as con:
        cur = con.execute("UPDATE users SET is_blocked=? WHERE id=?", (int(body.blocked), uid))
        if not cur.rowcount:
            fail(404, "not_found", "Пользователь не найден")
    return {"blocked": body.blocked}


app.include_router(api)
