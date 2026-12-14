"use client";

import { useState } from "react";

import { LoadState } from "@/components/ui/Bits";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";

import AdminHeader from "./AdminHeader";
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
  const [openId, setOpenId] = useState(null);

  const toggleBlock = async (u) => {
    setActionError(null);
    const blocked = !u.blocked;
    setData((d) => ({ ...d, users: d.users.map((x) => (x.id === u.id ? { ...x, blocked } : x)) }));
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
        <AdminHeader title="Пользователи" />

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
                      {(u.limits.day !== null || u.limits.week !== null) && (
                        <span className={styles.limitBadge}>
                          лимит {u.limits.day ?? data.defaults.day}/{u.limits.week ?? data.defaults.week}
                        </span>
                      )}
                    </p>
                    <p className={styles.userMeta}>{u.meta}</p>
                  </div>
                  <div className={styles.userActions}>
                    <button
                      type="button"
                      className={`${styles.ghost} ${styles.small}`}
                      onClick={() => setOpenId(openId === u.id ? null : u.id)}
                      aria-expanded={openId === u.id}
                    >
                      Лимиты
                    </button>
                    {!u.isAdmin && (
                      <button type="button" className={u.blocked ? styles.unblock : styles.block} onClick={() => toggleBlock(u)}>
                        {u.blocked ? "Разблок." : "Блок"}
                      </button>
                    )}
                  </div>
                </div>
                {u.note && <p className={styles.userNote}>{u.note}</p>}
                {openId === u.id && (
                  <UserLimits
                    user={u}
                    defaults={data.defaults}
                    onSaved={(limits) =>
                      setData((d) => ({ ...d, users: d.users.map((x) => (x.id === u.id ? { ...x, limits } : x)) }))
                    }
                  />
                )}
              </li>
            ))}
            {items.length === 0 && <li className={styles.empty}>Никого не нашли</li>}
          </ul>
        )}
      </div>
    </main>
  );
}

const toField = (v) => (v === null || v === undefined ? "" : String(v));
const fromField = (v) => (v === "" ? null : Number(v));

function UserLimits({ user, defaults, onSaved }) {
  const [day, setDay] = useState(toField(user.limits.day));
  const [week, setWeek] = useState(toField(user.limits.week));
  const [bonus, setBonus] = useState(toField(user.limits.bonus));
  const [state, setState] = useState(null);

  const save = async (values) => {
    setState("saving");
    try {
      await api(`/admin/users/${user.id}/limits`, { method: "PUT", body: values });
      onSaved({ day: values.day, week: values.week, bonus: values.bonus ?? user.limits.bonus });
      setState("saved");
    } catch (e) {
      setState(e.message);
    }
  };

  const digits = (setter) => (e) => setter(e.target.value.replace(/\D/g, ""));

  return (
    <form
      className={styles.limitsEditor}
      onSubmit={(e) => {
        e.preventDefault();
        save({ day: fromField(day), week: fromField(week), bonus: fromField(bonus) ?? 0 });
      }}
    >
      <div className={`${styles.formRow} ${styles.formRow3}`}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>В день</span>
          <input className={styles.input} inputMode="numeric" value={day} placeholder={String(defaults.day)} onChange={digits(setDay)} />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>В неделю</span>
          <input className={styles.input} inputMode="numeric" value={week} placeholder={String(defaults.week)} onChange={digits(setWeek)} />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Бонус</span>
          <input className={styles.input} inputMode="numeric" value={bonus} placeholder="0" onChange={digits(setBonus)} />
        </label>
      </div>
      <p className={styles.note}>Пустое поле — как у всех ({defaults.day} в день, {defaults.week} в неделю).</p>
      {state && state !== "saving" && (
        <p className={state === "saved" ? styles.saved : styles.actionError}>{state === "saved" ? "Сохранено" : state}</p>
      )}
      <div className={styles.buttons}>
        <button
          type="button"
          className={styles.ghost}
          disabled={state === "saving"}
          onClick={() => {
            setDay("");
            setWeek("");
            save({ day: null, week: null });
          }}
        >
          Как у всех
        </button>
        <button type="submit" className={`${styles.primary} ${styles.small}`} disabled={state === "saving"}>
          Сохранить
        </button>
      </div>
    </form>
  );
}
