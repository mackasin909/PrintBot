"use client";

// Клиент API бэкенда. Каждый запрос подписан Telegram: Authorization: tma <initData>.
//
// Адрес API постоянный: сервер на VPS. Для разработки его можно заменить переменной
// NEXT_PUBLIC_API_URL. Адрес из ссылки (?api=...) не читаем: в старых кнопках бота
// остались адреса выключенных туннелей.
const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "https://teginprint.duckdns.org").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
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
  if (!initData()) throw new ApiError(401, "no_telegram", "Откройте приложение через бота в Telegram.");
  let res;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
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
    if (!initData()) return reject(new ApiError(401, "no_telegram", "Откройте приложение через бота в Telegram."));
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/api/files`);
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
  if (!initData()) throw new ApiError(401, "no_telegram", "Откройте приложение через бота в Telegram.");
  let res;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method, headers: { Authorization: `tma ${initData()}` }, body: form });
  } catch {
    throw new ApiError(0, "offline", "Сервер печати недоступен. Попробуйте позже.");
  }
  return parse(res);
}

// Картинка с авторизацией (превью макета) -> object URL.
export async function apiBlobUrl(path) {
  const res = await fetch(`${API_BASE}/api${path}`, { headers: { Authorization: `tma ${initData()}` } });
  if (!res.ok) throw new ApiError(res.status, "error", "Нет превью");
  return URL.createObjectURL(await res.blob());
}
