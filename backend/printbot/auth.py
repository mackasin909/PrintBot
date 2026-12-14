"""Проверка данных, которые Telegram подписывает токеном бота (initData и ответ requestContact).

https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
"""

import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl

from . import config

MAX_AGE = 24 * 3600  # initData старше суток не принимаем


class AuthError(Exception):
    pass


def verify(raw: str, max_age: int = MAX_AGE) -> dict:
    """Возвращает поля строки, если подпись верна. Поля user/contact уже разобраны из JSON."""
    if not raw or not config.BOT_TOKEN:
        raise AuthError("Нет данных Telegram")
    fields = dict(parse_qsl(raw, keep_blank_values=True, strict_parsing=False))
    received = fields.pop("hash", "")
    # Поле signature (подпись для сторонних сервисов) остаётся в строке проверки, как у aiogram.
    check_string = "\n".join(f"{k}={v}" for k, v in sorted(fields.items()))
    secret = hmac.new(b"WebAppData", config.BOT_TOKEN.encode(), hashlib.sha256).digest()
    expected = hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, received):
        raise AuthError("Неверная подпись Telegram")
    try:
        auth_date = int(fields.get("auth_date", "0"))
    except ValueError as e:
        raise AuthError("Неверная дата") from e
    if max_age and time.time() - auth_date > max_age:
        raise AuthError("Данные Telegram устарели, откройте приложение заново")
    for key in ("user", "contact"):
        if key in fields:
            fields[key] = json.loads(fields[key])
    return fields


def user_from_header(header: str | None) -> dict:
    """Заголовок Authorization: "tma <initData>" -> поля initData (user, start_param, ...)."""
    if not header or not header.startswith("tma "):
        raise AuthError("Откройте приложение через Telegram")
    data = verify(header[4:])
    if not isinstance(data.get("user"), dict) or "id" not in data["user"]:
        raise AuthError("В данных Telegram нет пользователя")
    return data
