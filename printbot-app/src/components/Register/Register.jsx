"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { CheckIcon, PrinterIcon } from "@/components/ui/Icons";
import { useApi } from "@/hooks/useApi";
import { useTelegramUser } from "@/hooks/useTelegramUser";
import { api } from "@/lib/api";

import styles from "./Register.module.scss";

const universities = ["Нархоз", "КазНУ", "КБТУ", "AlmaU", "СДУ"];
const courses = ["1 курс", "2 курс", "3 курс", "4 курс", "Магистратура"];

export default function Register() {
  const router = useRouter();
  const tgUser = useTelegramUser();
  const me = useApi("/me");
  const [agree, setAgree] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const name = me.data?.user.fullName || tgUser?.fullName || "";
  const canSubmit = agree && !saving;

  const save = async (form) => {
    setSaving(true);
    setError(null);
    try {
      await api("/me/profile", {
        method: "PUT",
        body: { university: form.get("university"), course: form.get("course") },
      });
      router.push("/");
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  };

  return (
    <main className="app-screen">
      <form
        className="screen"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) save(new FormData(e.currentTarget));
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
            <input className={styles.input} value={name} readOnly placeholder="Имя из Telegram" />
            <span className={styles.hint}>Берём из профиля Telegram</span>
          </label>

          <div className={styles.twoCols}>
            <label className={styles.field}>
              <span className={styles.label}>Университет</span>
              <select
                key={me.data?.user.university || "u"}
                name="university"
                className={`${styles.input} ${styles.select}`}
                defaultValue={me.data?.user.university || universities[0]}
              >
                {universities.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Курс</span>
              <select
                key={me.data?.user.course || "c"}
                name="course"
                className={`${styles.input} ${styles.select}`}
                defaultValue={me.data?.user.course || courses[0]}
              >
                {courses.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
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

        <p className={styles.hint}>
          Номер телефона попросим один раз — при первой бесплатной печати. Он защищает лимиты от фейковых аккаунтов.
        </p>

        {error && <p className={styles.errorText}>{error}</p>}

        <div className="spacer" />

        <div className="bottom-action">
          <button type="submit" className={styles.submit} disabled={!canSubmit}>
            {saving ? "Сохраняем…" : "Сохранить и печатать"}
          </button>
        </div>
      </form>
    </main>
  );
}
