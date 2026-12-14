"use client";

import { api } from "./api";

const tg = () => (typeof window === "undefined" ? null : window.Telegram?.WebApp);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Просит у пользователя номер телефона через Telegram и сохраняет его на сервере.
 * Возвращает true, если номер сохранён.
 *
 * Telegram отдаёт подписанный ответ (проверяем на сервере), а заодно присылает контакт боту.
 * Если подписанного ответа нет (старый клиент), ждём, пока номер сохранит бот.
 */
export function requestPhone() {
  return new Promise((resolve) => {
    const app = tg();
    if (!app?.requestContact) {
      resolve(false);
      return;
    }
    app.requestContact(async (shared, result) => {
      if (!shared) {
        resolve(false);
        return;
      }
      if (result?.response) {
        try {
          await api("/me/phone", { method: "POST", body: { response: result.response } });
          resolve(true);
          return;
        } catch {
          // попробуем дождаться бота
        }
      }
      for (let i = 0; i < 8; i++) {
        await sleep(1000);
        try {
          const me = await api("/me");
          if (me.user.hasPhone) {
            resolve(true);
            return;
          }
        } catch {
          // повторим
        }
      }
      resolve(false);
    });
  });
}

export function haptic(type = "success") {
  try {
    tg()?.HapticFeedback?.notificationOccurred(type);
  } catch {
    // не во всех клиентах
  }
}
