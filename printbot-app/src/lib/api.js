"use client";

// Клиент API бэкенда. Каждый запрос подписан Telegram: Authorization: tma <initData>.
//
// Адрес API:
//   1. NEXT_PUBLIC_API_URL — если задан при сборке (постоянный адрес);
//   2. иначе ?api=... в ссылке, с которой бот открыл мини-апп (адрес Cloudflare Tunnel),
//      запоминается на время сессии, чтобы работали переходы между экранами.

const STORAGE_KEY = "printbot_api";
// Из ссылки принимаем только адреса бесплатного туннеля Cloudflare.
const ALLOWED_FROM_LINK = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function apiBase() {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "");
  if (typeof window === "undefined") return "";
  const fromLink = new URLSearchParams(window.location.search).get("api");
  if (fromLink && ALLOWED_FROM_LINK.test(fromLink)) {
    sessionStorage.setItem(STORAGE_KEY, fromLink);
    return fromLink;
  }
  return sessionStorage.getItem(STORAGE_KEY) || "";
}

function initData() {
  return typeof window === "undefined" ? "" : window.Telegram?.WebApp?.initData || "";
}

async function parse(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    // пустой или не-JSON ответ
  }
  if (!res.ok) {
    throw new ApiError(res.status, body?.code || "error", body?.message || "Что-то пошло не так. Попробуйте ещё раз.");
  }
  return body;
}

export async function api(path, { method = "GET", body } = {}) {
  const base = apiBase();
  if (!initData()) throw new ApiError(401, "no_telegram", "Откройте приложение через бота в Telegram.");
  if (!base) throw new ApiError(0, "no_api", "Не удалось найти сервер печати. Откройте приложение кнопкой в боте.");
  let res;
  try {
    res = await fetch(`${base}/api${path}`, {
      method,
      headers: {
        Authorization: `tma ${initData()}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "offline", "Сервер печати недоступен. Возможно, точка выключена — попробуйте позже.");
  }
  return parse(res);
}

// Загрузка файла с прогрессом (fetch не умеет сообщать прогресс отправки).
export function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const base = apiBase();
    if (!initData()) return reject(new ApiError(401, "no_telegram", "Откройте приложение через бота в Telegram."));
    if (!base) return reject(new ApiError(0, "no_api", "Не удалось найти сервер печати."));
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${base}/api/files`);
    xhr.setRequestHeader("Authorization", `tma ${initData()}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      let body = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // не JSON
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else reject(new ApiError(xhr.status, body?.code || "error", body?.message || "Не удалось загрузить файл."));
    };
    xhr.onerror = () => reject(new ApiError(0, "offline", "Сервер печати недоступен. Попробуйте позже."));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

// Отправка формы с файлом (админка: макеты рекламы).
export async function apiForm(path, form, { method = "POST" } = {}) {
  const base = apiBase();
  if (!initData()) throw new ApiError(401, "no_telegram", "Откройте приложение через бота в Telegram.");
  if (!base) throw new ApiError(0, "no_api", "Не удалось найти сервер печати.");
  let res;
  try {
    res = await fetch(`${base}/api${path}`, { method, headers: { Authorization: `tma ${initData()}` }, body: form });
  } catch {
    throw new ApiError(0, "offline", "Сервер печати недоступен. Попробуйте позже.");
  }
  return parse(res);
}

// Картинка с авторизацией (превью макета) -> object URL.
export async function apiBlobUrl(path) {
  const base = apiBase();
  const res = await fetch(`${base}/api${path}`, { headers: { Authorization: `tma ${initData()}` } });
  if (!res.ok) throw new ApiError(res.status, "error", "Нет превью");
  return URL.createObjectURL(await res.blob());
}
