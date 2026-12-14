"""Бесплатный Cloudflare Tunnel: открывает локальный API наружу по HTTPS.

Адрес вида https://<случайные-слова>.trycloudflare.com меняется при каждом запуске,
поэтому бот передаёт его мини-аппу в ссылке кнопки (?api=...), и в Vercel ничего менять не нужно.
"""

import asyncio
import logging
import os
import re
import shutil
from pathlib import Path

from . import config

log = logging.getLogger("printbot.tunnel")
URL_RE = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")


def find_cloudflared() -> str | None:
    for cand in (
        os.getenv("CLOUDFLARED_PATH"),
        shutil.which("cloudflared"),
        r"C:\Program Files (x86)\cloudflared\cloudflared.exe",
        r"C:\Program Files\cloudflared\cloudflared.exe",
    ):
        if cand and Path(cand).exists():
            return cand
    return None


async def start() -> tuple[str | None, asyncio.subprocess.Process | None]:
    exe = find_cloudflared()
    if not exe:
        log.warning("cloudflared не найден — API доступен только с этого компьютера")
        return None, None
    last = ""
    proc = await asyncio.create_subprocess_exec(
        exe,
        "tunnel",
        "--no-autoupdate",
        # HTTP/2 поверх TCP 443: QUIC (UDP) часто режут провайдеры и Wi-Fi в вузах.
        "--protocol",
        "http2",
        "--url",
        f"http://127.0.0.1:{config.API_PORT}",
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.PIPE,
    )
    url = None
    try:
        async with asyncio.timeout(60):
            while line := await proc.stderr.readline():
                text = line.decode(errors="ignore")
                if " ERR " in text or "failed" in text:
                    last = text.strip()
                if not url and (m := URL_RE.search(text)):
                    url = m.group(0)
                # Адрес бесполезен, пока cloudflared не подключился к Cloudflare.
                if url and "Registered tunnel connection" in text:
                    asyncio.create_task(_drain(proc))
                    log.info("Туннель: %s", url)
                    return url, proc
    except TimeoutError:
        pass
    log.warning("cloudflared не выдал адрес туннеля: %s", last or "не подключился за 60 секунд")
    if proc.returncode is None:
        proc.terminate()
    return None, None


async def keep_trying(on_ready) -> asyncio.subprocess.Process | None:
    """Пытается поднять туннель, пока не получится (Cloudflare иногда отвечает 429). on_ready(url) — колбэк."""
    delay = 15
    while True:
        url, proc = await start()
        if url:
            await on_ready(url)
            return proc
        if not find_cloudflared():
            return None
        log.info("Повтор туннеля через %s с", delay)
        await asyncio.sleep(delay)
        delay = min(delay * 2, 300)


async def _drain(proc) -> None:
    # cloudflared пишет логи в stderr; если их не читать, буфер переполнится и туннель встанет.
    while line := await proc.stderr.readline():
        text = line.decode(errors="ignore").strip()
        if " ERR " in text:
            log.warning("cloudflared: %s", text[:300])
    log.warning("cloudflared остановился — мини-апп не достучится до сервера, перезапустите main.py")
