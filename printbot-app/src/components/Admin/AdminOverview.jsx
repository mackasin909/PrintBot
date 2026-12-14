"use client";

import { useState } from "react";

import { LoadState } from "@/components/ui/Bits";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";

import AdminTabs from "./AdminTabs";
import styles from "./Admin.module.scss";

const periods = [
  { id: "today", label: "Сегодня" },
  { id: "week", label: "Неделя" },
  { id: "month", label: "Месяц" },
];

export default function AdminOverview() {
  const [period, setPeriod] = useState("today");
  const { data, error, loading, reload, setData } = useApi(`/admin/overview?period=${period}`, { refreshMs: 15000 });
  const [toggling, setToggling] = useState(false);
  const [actionError, setActionError] = useState(null);

  const togglePause = async () => {
    setToggling(true);
    setActionError(null);
    try {
      const res = await api("/admin/pause", { method: "POST", body: { paused: !data.printer.paused } });
      setData((d) => ({ ...d, printer: { ...d.printer, paused: res.paused } }));
    } catch (e) {
      setActionError(e.message);
    }
    setToggling(false);
  };

  const printer = data?.printer;
  const badge = !printer
    ? null
    : printer.paused
      ? { cls: styles.badgePaused, text: "Пауза" }
      : printer.online
        ? { cls: styles.badgeOnline, text: "Онлайн" }
        : { cls: styles.badgePaused, text: "Офлайн" };

  return (
    <main className="app-screen" data-theme="dark">
      <div className="screen">
        <header>
          <p className={styles.eyebrow}>Админ</p>
          <h1 className={styles.title}>{data?.point || "Точка печати"}</h1>
        </header>

        <AdminTabs />

        {!data ? (
          <LoadState dark loading={loading} error={error} onRetry={reload} />
        ) : (
          <>
            <div className={styles.chips} role="tablist">
              {periods.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={period === p.id}
                  className={`${styles.chip} ${period === p.id ? styles.chipOn : ""}`}
                  onClick={() => setPeriod(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid--2">
              {data.stats.map((s) => (
                <div key={s.label} className={styles.stat}>
                  <span className={styles.statLabel}>{s.label}</span>
                  <span className={styles.statValue}>{s.value}</span>
                </div>
              ))}
            </div>

            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>Состояние принтера</h2>
                <span className={badge.cls}>{badge.text}</span>
              </div>

              <dl className={styles.facts}>
                <div>
                  <dt>Принтер</dt>
                  <dd>{printer.printerName}</dd>
                </div>
                <div>
                  <dt>В очереди</dt>
                  <dd>{printer.queue}</dd>
                </div>
                <div>
                  <dt>Режим</dt>
                  <dd className={printer.dryRun ? styles.warn : ""}>
                    {printer.dryRun ? "Тест: без печати" : "Печать по кнопке, без QR"}
                  </dd>
                </div>
              </dl>

              <div className={styles.errors}>
                <p className={styles.errorsTitle}>Ошибки печати</p>
                {data.errors.length === 0 && <p className={styles.muted}>Ошибок нет</p>}
                {data.errors.map((e, i) => (
                  <div key={`${e.time}-${i}`} className={styles.errorRow}>
                    <span className={styles.errorTime}>{e.time}</span>
                    <span className={styles.errorText}>{e.text}</span>
                  </div>
                ))}
              </div>

              {actionError && <p className={styles.actionError}>{actionError}</p>}

              <button
                type="button"
                className={printer.paused ? styles.primary : styles.outlineDanger}
                onClick={togglePause}
                disabled={toggling}
              >
                {printer.paused ? "Включить точку" : "Пауза точки"}
              </button>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
