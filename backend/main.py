"""PrintBot: запускает всё сразу — API для мини-аппа, Telegram-бота и очередь печати.

    .venv\\Scripts\\activate
    pip install -r requirements.txt
    python main.py

Настройки — в .env (образец: .env.example). API слушает http://127.0.0.1:8000;
наружу его открывает Cloudflare Tunnel (см. README.md).
"""

import asyncio
import logging
from contextlib import asynccontextmanager

import uvicorn
from aiogram import Bot

from printbot import api, bot, config, db, jobs, tunnel

log = logging.getLogger("printbot")


async def run_bot(tg: Bot) -> None:
    delay = 5
    while True:
        try:
            api.state["bot_username"] = await bot.setup(tg)
            jobs.set_notifier(lambda uid, text: tg.send_message(uid, text))
            log.info("Бот @%s запущен", api.state["bot_username"])
            await bot.dp.start_polling(tg, handle_signals=False)
            return
        except asyncio.CancelledError:
            raise
        except Exception as e:
            log.warning("Бот не запустился (%s), повтор через %s с", e, delay)
            await asyncio.sleep(delay)
            delay = min(delay * 2, 300)


@asynccontextmanager
async def lifespan(_app):
    db.init_db()
    tasks = [asyncio.create_task(jobs.print_loop()), asyncio.create_task(jobs.cleanup_loop())]
    tunnel_proc = None
    if not config.PUBLIC_API_URL and config.TUNNEL == "quick":
        url, tunnel_proc = await tunnel.start()
        if url:
            config.PUBLIC_API_URL = url
    log.info("Мини-апп откроется по ссылке: %s", config.webapp_url() or "— (не задан WEBAPP_URL)")
    tg = Bot(config.BOT_TOKEN) if config.BOT_TOKEN else None
    if tg:
        # Бот стартует в фоне: если Telegram недоступен, API и печать всё равно работают.
        tasks.append(asyncio.create_task(run_bot(tg)))
    else:
        log.warning("Нет BOT_TOKEN: бот выключен, а мини-апп не сможет войти (нечем проверять подпись)")

    if not config.find_soffice():
        log.warning("LibreOffice не найден — принимаем только PDF и картинки")
    if config.PRINT_DRY_RUN:
        log.warning("PRINT_DRY_RUN=1 — задания отмечаются напечатанными, но на принтер не уходят")
    elif not config.find_sumatra():
        log.warning("SumatraPDF не найден — печать будет падать с ошибкой")
    log.info("Админы: %s", ", ".join(sorted(config.ADMIN_USERNAMES)) or "—")

    yield

    for t in tasks:
        t.cancel()
    if tg:
        await tg.session.close()
    if tunnel_proc:
        tunnel_proc.terminate()


api.app.router.lifespan_context = lifespan

if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    uvicorn.run(api.app, host=config.API_HOST, port=config.API_PORT, log_level="info")
