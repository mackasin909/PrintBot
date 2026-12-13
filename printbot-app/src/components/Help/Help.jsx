"use client";

import { useState } from "react";

import TabBar from "@/components/ui/TabBar";
import { LargeHeader } from "@/components/ui/PageHeader";
import { ChatIcon, MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { faq } from "@/data/mock";

import styles from "./Help.module.scss";

const problems = ["Принтер не печатает", "Замялась бумага", "Листы списались, а печати нет", "Вопрос по оплате"];

const SUPPORT_URL = "https://t.me/printbot_support";

export default function Help() {
  const [open, setOpen] = useState(0);

  const writeSupport = () => {
    const tg = window.Telegram?.WebApp;
    if (tg?.openTelegramLink) tg.openTelegramLink(SUPPORT_URL);
    else window.open(SUPPORT_URL, "_blank");
  };

  return (
    <main className="app-screen">
      <div className="screen screen--with-tabbar">
        <LargeHeader title="Помощь" subtitle="Отвечаем в Telegram с 9:00 до 21:00" />

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Что случилось?</h2>
          <div className="grid grid--2">
            {problems.map((p) => (
              <button key={p} type="button" className={`card ${styles.problem}`} onClick={writeSupport}>
                {p}
              </button>
            ))}
          </div>
        </section>

        <section className={`card ${styles.faq}`}>
          <h2 className={styles.faqTitle}>Частые вопросы</h2>
          {faq.map((item, i) => {
            const isOpen = open === i;
            return (
              <div key={item.q} className={styles.faqItem}>
                <button
                  type="button"
                  className={styles.question}
                  onClick={() => setOpen(isOpen ? -1 : i)}
                  aria-expanded={isOpen}
                >
                  <span>{item.q}</span>
                  {isOpen ? <MinusIcon size={18} /> : <PlusIcon size={18} />}
                </button>
                <div className={`${styles.answerWrap} ${isOpen ? styles.answerOpen : ""}`}>
                  <p className={styles.answer}>{item.a}</p>
                </div>
              </div>
            );
          })}
        </section>

        <div className="spacer" />

        <button type="button" className={styles.support} onClick={writeSupport}>
          <ChatIcon size={22} />
          Написать в поддержку
        </button>
      </div>

      <TabBar />
    </main>
  );
}
