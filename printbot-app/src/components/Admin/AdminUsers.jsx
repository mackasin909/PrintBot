"use client";

import { useState } from "react";

import { adminUsers } from "@/data/mock";

import AdminTabs from "./AdminTabs";
import styles from "./Admin.module.scss";

const filters = [
  { id: "all", label: "Все" },
  { id: "suspicious", label: "Подозрительные" },
  { id: "blocked", label: "Заблокированы" },
];

export default function AdminUsers() {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [blocked, setBlocked] = useState(() => new Set(adminUsers.filter((u) => u.flag === "blocked").map((u) => u.id)));

  const toggleBlock = (id) =>
    setBlocked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const q = query.trim().toLowerCase();
  const items = adminUsers.filter((u) => {
    if (filter === "suspicious" && u.flag !== "suspicious") return false;
    if (filter === "blocked" && !blocked.has(u.id)) return false;
    if (q && !`${u.name} ${u.meta}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <main className="app-screen" data-theme="dark">
      <div className="screen">
        <header>
          <p className={styles.eyebrow}>Админ</p>
          <h1 className={styles.title}>Пользователи</h1>
        </header>

        <AdminTabs />

        <input
          type="search"
          className={styles.search}
          placeholder="Имя, @username или телефон"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Поиск пользователей"
        />

        <div className={styles.chips} role="tablist">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={`${styles.chip} ${filter === f.id ? styles.chipOn : ""}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <ul className="stack stack--md">
          {items.map((u) => {
            const isBlocked = blocked.has(u.id);
            return (
              <li key={u.id} className={`${styles.userCard} ${isBlocked ? styles.userBlocked : ""}`}>
                <div className={styles.userRow}>
                  <span className={styles.userAvatar}>{u.initials}</span>
                  <div className={styles.userInfo}>
                    <p className={styles.userName}>{u.name}</p>
                    <p className={styles.userMeta}>{u.meta}</p>
                  </div>
                  <button
                    type="button"
                    className={isBlocked ? styles.unblock : styles.block}
                    onClick={() => toggleBlock(u.id)}
                  >
                    {isBlocked ? "Разблок." : "Блок"}
                  </button>
                </div>
                {u.note && <p className={styles.userNote}>{u.note}</p>}
              </li>
            );
          })}
          {items.length === 0 && <li className={styles.empty}>Никого не нашли</li>}
        </ul>
      </div>
    </main>
  );
}
