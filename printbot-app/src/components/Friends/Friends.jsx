"use client";

import { useState } from "react";

import TabBar from "@/components/ui/TabBar";
import { LoadState } from "@/components/ui/Bits";
import { SendIcon } from "@/components/ui/Icons";
import { useApi } from "@/hooks/useApi";

import styles from "./Friends.module.scss";

export default function Friends() {
  const [copied, setCopied] = useState(false);
  const { data, error, loading, reload } = useApi("/friends");
  const link = data?.link || "";
  const stats = data
    ? [
        { value: data.invited, label: "приглашено" },
        { value: data.printed, label: "напечатали" },
        { value: `+${data.earned}`, label: "листов тебе", accent: true },
      ]
    : [];

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // буфер обмена может быть недоступен вне https
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const share = () => {
    if (!link) return;
    const text = "Печатай бесплатно в универе: до 20 листов в день";
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    const tg = window.Telegram?.WebApp;
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, "_blank");
  };

  return (
    <main className="app-screen">
      <div className="screen screen--with-tabbar">
        <section className={styles.hero}>
          <p className={styles.heroEyebrow}>Пригласи друга</p>
          <h1 className={styles.heroTitle}>
            +{data?.referrerBonus ?? 10} листов тебе и +{data?.inviteeBonus ?? 5} другу
          </h1>
          <p className={styles.heroText}>Бонус начисляется, когда друг зарегистрируется и напечатает первый файл.</p>
        </section>

        {!data ? (
          <LoadState loading={loading} error={error} onRetry={reload} />
        ) : (
          <>
        <section className={`card ${styles.card}`}>
          <p className={styles.label}>Твоя ссылка</p>
          <div className={styles.linkRow}>
            <span className={styles.link}>{link ? link.replace(/^https:\/\//, "") : "ссылка появится, когда бот будет запущен"}</span>
            <button type="button" className={styles.copy} onClick={copy} disabled={!link}>
              {copied ? "Скопировано" : "Копировать"}
            </button>
          </div>
          <button type="button" className={styles.share} onClick={share} disabled={!link}>
            <SendIcon size={20} />
            Отправить в Telegram
          </button>
        </section>

        <div className="grid grid--3">
          {stats.map((s) => (
            <div key={s.label} className={`card ${styles.stat}`}>
              <span className={`${styles.statValue} ${s.accent ? styles.statAccent : ""}`}>{s.value}</span>
              <span className={styles.statLabel}>{s.label}</span>
            </div>
          ))}
        </div>

        <section className={`card ${styles.list}`}>
          <h2 className={styles.listTitle}>Друзья</h2>
          {data.friends.length === 0 && (
            <p className={styles.emptyList}>Пока никого. Отправьте ссылку — друзья появятся здесь.</p>
          )}
          <ul>
            {data.friends.map((f) => (
              <li key={f.id} className={styles.friend}>
                <span className={`${styles.avatar} ${styles[`tone_${f.tone}`]}`}>{f.initials}</span>
                <span className={styles.friendName}>{f.name}</span>
                <span className={f.credited ? styles.credited : styles.waiting}>{f.status}</span>
              </li>
            ))}
          </ul>
        </section>
          </>
        )}
      </div>

      <TabBar />
    </main>
  );
}
