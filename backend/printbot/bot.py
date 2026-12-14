"""Telegram-бот PrintBot.

  • /start — регистрирует студента, учитывает приглашение (ref_<id>) и даёт кнопку «Открыть печать»;
  • принимает файлы, пересланные из других чатов, переводит их в PDF — файл появляется в мини-аппе;
  • получает номер телефона, когда мини-апп просит его через requestContact;
  • сообщает о готовности печати и о бонусах за друзей (через jobs.notify).

Запускается вместе с API из main.py.
"""

import asyncio
import logging
import time
from pathlib import Path

from aiogram import Bot, Dispatcher, F
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, MenuButtonWebApp, Message, WebAppInfo

from . import config, db
from .convert import ConvertError, check_extension, process_upload

log = logging.getLogger("printbot.bot")
dp = Dispatcher()


def tg_user(u) -> dict:
    return {"id": u.id, "username": u.username, "first_name": u.first_name, "last_name": u.last_name}


def open_app_kb(text: str = "Открыть печать") -> InlineKeyboardMarkup | None:
    url = config.webapp_url()
    if not url:
        return None
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=text, web_app=WebAppInfo(url=url))]])


WELCOME = (
    f"Привет! Это бесплатная печать для студентов: до {config.DAY_LIMIT} листов в день.\n\n"
    "Откройте приложение, чтобы загрузить файл. Или просто перешлите сюда документ или картинку — "
    "переведу в PDF, и файл появится в приложении."
)


@dp.message(CommandStart())
async def cmd_start(message: Message, command: CommandObject, bot: Bot):
    await refresh_menu(bot, message.chat.id)
    with db.tx() as con:
        _, is_new = db.upsert_user(con, tg_user(message.from_user), db.parse_ref(command.args))
    text = WELCOME
    if is_new and db.parse_ref(command.args):
        text += (
            f"\n\nВас пригласил друг: после первой печати вы получите +{config.INVITEE_BONUS} бонусных листов."
        )
    await message.answer(text, reply_markup=open_app_kb())


@dp.message(Command("help"))
async def cmd_help(message: Message):
    await message.answer(
        "Как напечатать:\n"
        "1. Откройте приложение кнопкой ниже и загрузите файл (или перешлите его сюда).\n"
        "2. Выберите страницы и количество копий.\n"
        "3. Нажмите «Напечатать» и заберите листы у принтера.",
        reply_markup=open_app_kb(),
    )


@dp.message(Command("myid"))
async def cmd_myid(message: Message):
    await message.answer(f"Ваш Telegram ID: {message.from_user.id}")


@dp.message(F.contact)
async def on_contact(message: Message, bot: Bot):
    """Номер приходит сюда, когда пользователь нажимает «Поделиться» в мини-аппе."""
    contact = message.contact
    if contact.user_id != message.from_user.id:
        await message.answer("Нужен ваш собственный номер — отправьте его через кнопку в приложении.")
        return
    with db.tx() as con:
        db.upsert_user(con, tg_user(message.from_user))
        db.save_phone(con, message.from_user.id, contact.phone_number)
    await refresh_menu(bot, message.chat.id)
    await message.answer("Номер сохранён. Можно печатать!", reply_markup=open_app_kb("Вернуться к печати"))


@dp.message(F.document | F.photo)
async def on_document(message: Message, bot: Bot):
    user = message.from_user
    with db.tx() as con:
        row, _ = db.upsert_user(con, tg_user(user))
    await refresh_menu(bot, message.chat.id)
    if row["is_blocked"]:
        await message.answer("Доступ к печати ограничен. Напишите в поддержку.")
        return

    if message.photo:
        media, name, size = message.photo[-1], f"Фото_{time.strftime('%d.%m_%H-%M')}.jpg", message.photo[-1].file_size
    else:
        media, name, size = message.document, message.document.file_name or "file.pdf", message.document.file_size

    try:
        ext = check_extension(name)
    except ConvertError as e:
        await message.answer(str(e))
        return
    if size and size > config.MAX_FILE_MB * 1024 * 1024:
        await message.answer(
            f"Файл больше {config.MAX_FILE_MB} МБ — через бота его не передать. Сожмите его и пришлите снова.",
        )
        return

    user_dir = config.UPLOADS / str(user.id)
    user_dir.mkdir(parents=True, exist_ok=True)
    raw = user_dir / f"{time.time_ns()}{ext}"
    await bot.download(media, destination=raw)

    status = await message.answer("Перевожу в PDF…") if ext != ".pdf" else None
    try:
        pdf, pages = await asyncio.to_thread(process_upload, raw, name)
    except ConvertError as e:
        text = str(e)
        await (status.edit_text(text) if status else message.answer(text))
        return

    with db.tx() as con:
        con.execute(
            "INSERT INTO files (user_id, orig_name, path, size_bytes, pages, source, status, created_at) "
            "VALUES (?,?,?,?,?,'bot','ready',?)",
            (user.id, name, str(pdf), size or Path(pdf).stat().st_size, pages, db.now()),
        )
    text = f"«{name}» — {pages} стр. Файл уже в приложении: выберите страницы и нажмите «Напечатать»."
    if status:
        await status.edit_text(text, reply_markup=open_app_kb("Настроить печать"))
    else:
        await message.answer(text, reply_markup=open_app_kb("Настроить печать"))


@dp.message()
async def on_other(message: Message, bot: Bot):
    with db.tx() as con:
        db.upsert_user(con, tg_user(message.from_user))
    await refresh_menu(bot, message.chat.id)
    await message.answer(WELCOME, reply_markup=open_app_kb())


def menu_button() -> MenuButtonWebApp | None:
    url = config.webapp_url()
    return MenuButtonWebApp(text="Печать", web_app=WebAppInfo(url=url)) if url else None


async def refresh_menu(bot: Bot, chat_id: int) -> None:
    """Кнопка «Печать» для конкретного чата: общую кнопку перекрывают настройки BotFather,
    а в ссылке должен быть текущий адрес туннеля (?api=...)."""
    button = menu_button()
    if not button:
        return
    try:
        await bot.set_chat_menu_button(chat_id=chat_id, menu_button=button)
    except Exception as e:
        log.info("Не удалось обновить кнопку для %s: %s", chat_id, e)


async def refresh_all_menus(bot: Bot) -> None:
    """После смены адреса туннеля обновляем кнопку всем, кто уже писал боту."""
    with db.tx() as con:
        ids = [r["id"] for r in con.execute("SELECT id FROM users WHERE is_blocked=0")]
    for uid in ids:
        await refresh_menu(bot, uid)
        await asyncio.sleep(0.05)  # не больше ~20 запросов в секунду
    if ids:
        log.info("Кнопка «Печать» обновлена у %s пользователей", len(ids))


async def setup(bot: Bot) -> str:
    """Кнопка меню рядом с полем ввода открывает мини-апп. Возвращает @username бота."""
    me = await bot.get_me()
    if menu_button():
        await bot.set_chat_menu_button(menu_button=menu_button())
    return me.username
