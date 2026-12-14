"use client";

import { useState } from "react";

import { LoadState } from "@/components/ui/Bits";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";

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
  const { data, error, loading, reload, setData } = useApi(`/admin/users?filter=${filter}`);
  const [actionError, setActionError] = useState(null);

  const toggleBlock = async (u) => {
    setActionError(null);
    const blocked = !u.blocked;
    setData((d) => ({ users: d.users.map((x) => (x.id === u.id ? { ...x, blocked } : x)) }));
    try {
      await api(`/admin/users/${u.id}/block`, { method: "POST", body: { blocked } });
    } catch (e) {
      setActionError(e.message);
      reload();
    }
  };

  const q = query.trim().toLowerCase().replace(/^@/, "");
  const items = (data?.users || []).filter((u) => !q || `${u.name} ${u.meta}`.toLowerCase().includes(q));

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

        {actionError && <p className={styles.actionError}>{actionError}</p>}

        {!data ? (
          <LoadState dark loading={loading} error={error} onRetry={reload} />
        ) : (
          <ul className="stack stack--md">
            {items.map((u) => (
              <li key={u.id} className={`${styles.userCard} ${u.blocked ? styles.userBlocked : ""}`}>
                <div className={styles.userRow}>
                  <span className={styles.userAvatar}>{u.initials}</span>
                  <div className={styles.userInfo}>
                    <p className={styles.userName}>
                      {u.name}
                      {u.isAdmin && <span className={styles.adminTag}>админ</span>}
                    </p>
                    <p className={styles.userMeta}>{u.meta}</p>
                  </div>
                  {!u.isAdmin && (
                    <button type="button" className={u.blocked ? styles.unblock : styles.block} onClick={() => toggleBlock(u)}>
                      {u.blocked ? "Разблок." : "Блок"}
                    </button>
                  )}
                </div>
                {u.note && <p className={styles.userNote}>{u.note}</p>}
              </li>
            ))}
            {items.length === 0 && <li className={styles.empty}>Никого не нашли</li>}
          </ul>
        )}
      </div>
    </main>
  );
}
