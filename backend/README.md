# PrintBot backend

Одна программа на компьютере с принтером запускает сразу:

- **API для мини-аппа**: лимиты, файлы, печать, друзья, админка;
- **Telegram-бота**: `/start`, приглашения, приём файлов, номер телефона, уведомления;
- **очередь печати**: печатает на принтер Windows через SumatraPDF;
- **Cloudflare Tunnel**: открывает API наружу по HTTPS, чтобы до него достучался мини-апп на Vercel.

## 1. Установить программы (один раз)

```powershell
winget install --id SumatraPDF.SumatraPDF -e
```
```powershell
winget install --id Cloudflare.cloudflared -e
```
```powershell
winget install --id TheDocumentFoundation.LibreOffice -e
```

| Программа | Зачем | Без неё |
|---|---|---|
| SumatraPDF | тихая печать PDF на принтер | печать падает с ошибкой (листы возвращаются) |
| cloudflared | HTTPS-адрес для мини-аппа | мини-апп не видит сервер |
| LibreOffice | Word, PowerPoint, Excel, TXT → PDF | принимаются только PDF и фото |

## 2. Настроить `.env`

Скопируйте `.env.example` в `.env` (если ещё нет) и заполните:

- `BOT_TOKEN`: токен от @BotFather;
- `WEBAPP_URL`: адрес мини-аппа на Vercel;
- `ADMIN_USERNAMES=mackasin919`: кто видит админку (через запятую, без @);
- `PRINT_DRY_RUN=0`: печатать по-настоящему (`1` — только отмечать задания, без бумаги);
- `PRINTER_NAME`: пусто — принтер Windows по умолчанию (сейчас это HP LaserJet P1005).

## 3. Запустить

```powershell
cd backend; .\.venv\Scripts\activate; pip install -r requirements.txt; python main.py
```

В логе появится строка `Мини-апп откроется по ссылке: https://…vercel.app?api=https://….trycloudflare.com`.
Бот сам ставит эту ссылку на кнопку «Печать» рядом с полем ввода.

> Старый `bot.py` больше не нужен: если он запущен отдельно, остановите его.
> Бот может работать только в одном экземпляре.

## Как это связано с мини-аппом

Адрес бесплатного туннеля меняется при каждом запуске. Поэтому бот передаёт его мини-аппу
в ссылке кнопки (`?api=…`), а мини-апп запоминает его на время сессии. В Vercel ничего менять не надо.

Открывайте мини-апп **кнопкой «Печать» в боте**. Кнопка «Открыть» в профиле бота
и ссылки `t.me/<бот>/<app>` берут адрес из настроек BotFather, где нет `?api=`, и сервер там не найдётся.

Постоянный адрес (именованный туннель Cloudflare со своим доменом или VPS):
`TUNNEL=off` и `PUBLIC_API_URL=https://api.example.com` в `.env`, а в Vercel переменная
`NEXT_PUBLIC_API_URL` с тем же адресом.

## Правила

- Бесплатно: `DAY_LIMIT` листов в день (20) и `WEEK_LIMIT` в неделю (100).
- Номер телефона спрашивается при первой бесплатной печати (подписанный ответ Telegram + контакт боту).
- Друг пришёл по ссылке `t.me/<бот>?start=ref_<id>` и напечатал первый файл:
  пригласившему +`REFERRER_BONUS` (10), другу +`INVITEE_BONUS` (5) бонусных листов.
  Бонусные листы тратятся после дневного лимита.
- Печать сорвалась или отменена — листы возвращаются.
- Файл удаляется сразу после печати; не напечатанный — через 24 часа.
- Платная печать выключена: `PAID_PRINTING=0` здесь и `PAID_PRINTING = false`
  в `printbot-app/src/config/features.js`.
- QR на принтере выключен (`QR_PICKUP = false` там же): печать начинается сразу по кнопке.

## Файлы

```
main.py              запуск всего
printbot/config.py   настройки из .env
printbot/db.py       база SQLite, лимиты
printbot/auth.py     проверка подписи Telegram (initData, номер телефона)
printbot/api.py      HTTP API для мини-аппа
printbot/jobs.py     очередь печати, списание и возврат листов, бонусы за друзей
printbot/convert.py  перевод в PDF, выбор страниц
printbot/bot.py      Telegram-бот
printbot/tunnel.py   Cloudflare Tunnel
data/                база и загруженные файлы (не в git)
```
