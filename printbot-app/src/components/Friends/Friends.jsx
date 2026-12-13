"use client";

import { useState } from "react";

import TabBar from "@/components/ui/TabBar";
import { SendIcon } from "@/components/ui/Icons";
import { friends, user } from "@/data/mock";

import styles from "./Friends.module.scss";

const stats = [
  { value: "3", label: "приглашено" },
  { value: "2", label: "напечатали" },
  { value: "+20", label: "листов тебе", accent: true },
];

export default function Friends() {
  const [copied, setCopied] = useState(false);
  const link = `https://${user.referralLink}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // буфер обмена может быть недоступен вне https
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const share = () => {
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
          <h1 className={styles.heroTitle}>+10 листов тебе и +5 другу</h1>
          <p className={styles.heroText}>Бонус начисляется, когда друг зарегистрируется и напечатает первый файл.</p>
        </section>

        <section className={`card ${styles.card}`}>
          <p className={styles.label}>Твоя ссылка</p>
          <div className={styles.linkRow}>
            <span className={styles.link}>{user.referralLink}</span>
            <button type="button" className={styles.copy} onClick={copy}>
              {copied ? "Скопировано" : "Копировать"}
            </button>
          </div>
          <button type="button" className={styles.share} onClick={share}>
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
          <ul>
            {friends.map((f) => (
              <li key={f.id} className={styles.friend}>
                <span className={`${styles.avatar} ${styles[`tone_${f.tone}`]}`}>{f.initials}</span>
                <span className={styles.friendName}>{f.name}</span>
                <span className={f.credited ? styles.credited : styles.waiting}>{f.status}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <TabBar />
    </main>
  );
}
