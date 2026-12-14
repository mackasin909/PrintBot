"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { apiBase } from "@/lib/api";

// Сообщает Telegram, что мини-апп готов, разворачивает его на всю высоту
// и подстраивает цвет шапки Telegram под светлую или тёмную (админка) часть.
export default function TelegramInit() {
  const pathname = usePathname();

  useEffect(() => {
    // Запоминаем адрес сервера из ссылки бота (?api=...) до первого перехода между экранами.
    apiBase();
    const tg = window.Telegram?.WebApp;
    if (!tg) return;
    tg.ready();
    tg.expand();
  }, []);

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (!tg) return;
    const color = pathname.startsWith("/admin") ? "#0F172A" : "#F3F4F8";
    try {
      tg.setHeaderColor?.(color);
      tg.setBackgroundColor?.(color);
    } catch {
      // старые клиенты Telegram не поддерживают произвольные цвета
    }
  }, [pathname]);

  return null;
}
