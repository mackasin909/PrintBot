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
    proc = await asyncio.create_subprocess_exec(
        exe,
        "tunnel",
        "--no-autoupdate",
        "--url",
        f"http://127.0.0.1:{config.API_PORT}",
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        async with asyncio.timeout(40):
            while line := await proc.stderr.readline():
                if m := URL_RE.search(line.decode(errors="ignore")):
                    url = m.group(0)
                    asyncio.create_task(_drain(proc))
                    log.info("Туннель: %s", url)
                    return url, proc
    except TimeoutError:
        pass
    log.warning("cloudflared не выдал адрес туннеля за 40 секунд")
    proc.terminate()
    return None, None


async def _drain(proc) -> None:
    # cloudflared пишет логи в stderr; если их не читать, буфер переполнится и туннель встанет.
    while await proc.stderr.readline():
        pass
