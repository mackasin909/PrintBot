"use client";

import { useState } from "react";

import { Progress } from "@/components/ui/Bits";
import { adminErrors, adminStats, adPackages, printPoint } from "@/data/mock";

import AdminTabs from "./AdminTabs";
import styles from "./Admin.module.scss";

const periods = ["Сегодня", "Неделя", "Месяц"];

export default function AdminOverview() {
  const [period, setPeriod] = useState(periods[0]);
  const [paused, setPaused] = useState(false);

  return (
    <main className="app-screen" data-theme="dark">
      <div className="screen">
        <header>
          <p className={styles.eyebrow}>Админ</p>
          <h1 className={styles.title}>{printPoint.name}</h1>
        </header>

        <AdminTabs />

        <div className={styles.chips} role="tablist">
          {periods.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={period === p}
              className={`${styles.chip} ${period === p ? styles.chipOn : ""}`}
              onClick={() => setPeriod(p)}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="grid grid--2">
          {adminStats.map((s) => (
            <div key={s.label} className={styles.stat}>
              <span className={styles.statLabel}>{s.label}</span>
              <span className={styles.statValue}>{s.value}</span>
            </div>
          ))}
        </div>

        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Состояние принтера</h2>
            <span className={paused ? styles.badgePaused : styles.badgeOnline}>{paused ? "Пауза" : "Онлайн"}</span>
          </div>

          <div className={styles.meter}>
            <div className={styles.meterHead}>
              <span>Бумага</span>
              <b>≈ 360 листов · 72%</b>
            </div>
            <Progress value={72} color="#22C55E" trackColor="#334155" height={8} />
          </div>

          <div className={styles.meter}>
            <div className={styles.meterHead}>
              <span>Тонер</span>
              <b className={styles.warn}>≈ 1 700 стр. · 34%</b>
            </div>
            <Progress value={34} color="#F59E0B" trackColor="#334155" height={8} />
          </div>

          <div className={styles.errors}>
            <p className={styles.errorsTitle}>Ошибки сегодня</p>
            {adminErrors.map((e) => (
              <div key={e.time} className={styles.errorRow}>
                <span className={styles.errorTime}>{e.time}</span>
                <span className={styles.errorText}>{e.text}</span>
                <span className={styles.errorStatus}>{e.status}</span>
              </div>
            ))}
          </div>

          <div className="grid grid--2">
            <button type="button" className={styles.outlineDanger} onClick={() => setPaused((p) => !p)}>
              {paused ? "Включить точку" : "Пауза точки"}
            </button>
            <button type="button" className={styles.primary}>
              Бумагу доложили
            </button>
          </div>
        </section>

        <section className={styles.card}>
          <h2 className={styles.cardTitle}>Рекламные пакеты</h2>
          {adPackages.map((ad) => (
            <div key={ad.name} className={styles.meter}>
              <div className={styles.meterHead}>
                <span>{ad.name}</span>
                <span className={styles.muted}>
                  {ad.used.toLocaleString("ru-RU")} / {ad.total.toLocaleString("ru-RU")}
                </span>
              </div>
              <Progress value={ad.used} max={ad.total} color="#60A5FA" trackColor="#334155" height={8} />
            </div>
          ))}
          <p className={styles.note}>Отчёт рекламодателям уходит по понедельникам</p>
        </section>
      </div>
    </main>
  );
}
