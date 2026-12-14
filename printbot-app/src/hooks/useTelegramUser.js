"use client";

import { useSyncExternalStore } from "react";

// Пользователь, открывший мини-апп: Telegram кладёт его в initDataUnsafe.user.
// Эти данные не проверены, для отображения их хватает. Всё, что касается
// лимитов и прав, бэкенд должен проверять по подписанной строке initData.

const subscribe = () => () => {};
const getSnapshot = () => window.Telegram?.WebApp?.initDataUnsafe?.user ?? null;
const getServerSnapshot = () => null;

export function useTelegramUser() {
  const tgUser = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (!tgUser) return null;

  const firstName = (tgUser.first_name ?? "").trim();
  const lastName = (tgUser.last_name ?? "").trim();
  const fullName = [firstName, lastName].filter(Boolean).join(" ");
  const initials = [firstName, lastName]
    .filter(Boolean)
    .map((part) => part[0].toUpperCase())
    .join("");

  return {
    id: tgUser.id,
    username: tgUser.username ?? null,
    firstName: firstName || tgUser.username || "",
    fullName,
    initials: initials || (tgUser.username?.[0] ?? "").toUpperCase(),
    photoUrl: tgUser.photo_url ?? null,
  };
}
