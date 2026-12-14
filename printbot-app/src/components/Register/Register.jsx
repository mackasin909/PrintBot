"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { CheckIcon, PhoneIcon, PrinterIcon } from "@/components/ui/Icons";
import { useTelegramUser } from "@/hooks/useTelegramUser";

import styles from "./Register.module.scss";

const universities = ["Нархоз", "КазНУ", "КБТУ", "AlmaU", "СДУ"];
const courses = ["1 курс", "2 курс", "3 курс", "4 курс", "Магистратура"];

export default function Register() {
  const router = useRouter();
  const tgUser = useTelegramUser();
  // Пока пользователь не начал печатать, подставляем имя из Telegram.
  const [typedName, setName] = useState(null);
  const name = typedName ?? tgUser?.fullName ?? "";
  const [agree, setAgree] = useState(true);
  const [phoneShared, setPhoneShared] = useState(false);

  const sharePhone = () => {
    const tg = window.Telegram?.WebApp;
    if (tg?.requestContact) {
      tg.requestContact((ok) => ok && setPhoneShared(true));
    } else {
      setPhoneShared(true);
    }
  };

  const canSubmit = name.trim().length > 1 && agree;

  return (
    <main className="app-screen">
      <form
        className="screen"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) router.push("/");
        }}
      >
        <header className={styles.hero}>
          <span className={styles.logo}>
            <PrinterIcon size={30} />
          </span>
          <h1 className={styles.title}>Печатай бесплатно</h1>
          <p className={styles.lead}>
            До 20 листов в день. Печать оплачивают рекламодатели: их реклама на обороте листа.
          </p>
        </header>

        <section className={`card ${styles.form}`}>
          <label className={styles.field}>
            <span className={styles.label}>Имя и фамилия</span>
            <input
              className={styles.input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Как вас зовут"
              autoComplete="name"
            />
          </label>

          <div className={styles.twoCols}>
            <label className={styles.field}>
              <span className={styles.label}>Университет</span>
              <select className={`${styles.input} ${styles.select}`} defaultValue={universities[0]}>
                {universities.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Курс</span>
              <select className={`${styles.input} ${styles.select}`} defaultValue={courses[0]}>
                {courses.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>

          <div className={styles.field}>
            <span className={styles.label}>Номер телефона</span>
            <button
              type="button"
              className={`${styles.phoneButton} ${phoneShared ? styles.phoneShared : ""}`}
              onClick={sharePhone}
            >
              {phoneShared ? <CheckIcon size={20} /> : <PhoneIcon size={20} />}
              {phoneShared ? "Номер получен" : "Поделиться номером"}
            </button>
            <p className={styles.hint}>
              Один раз, через кнопку Telegram. Защищает лимиты от фейковых аккаунтов, номер никому не передаём.
            </p>
          </div>

          <label className={styles.checkbox}>
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span className={styles.checkmark} aria-hidden="true">
              <CheckIcon size={18} strokeWidth={3} />
            </span>
            <span>
              Согласен с правилами сервиса и обработкой персональных данных. Файлы удаляются сразу после печати.
            </span>
          </label>
        </section>

        <div className="spacer" />

        <div className="bottom-action">
          <button type="submit" className={styles.submit} disabled={!canSubmit}>
            Начать печатать
          </button>
        </div>
      </form>
    </main>
  );
}
