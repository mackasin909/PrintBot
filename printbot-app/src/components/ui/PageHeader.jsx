"use client";

import { useRouter } from "next/navigation";

import { ChevronLeftIcon } from "./Icons";
import styles from "./ui.module.scss";

// Заголовок экрана со стрелкой «назад».
// backHref — куда вернуться, если истории переходов нет (мини-апп открыли сразу на этом экране).
export default function PageHeader({ title, subtitle, backHref = "/" }) {
  const router = useRouter();

  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push(backHref);
  };

  return (
    <header className={styles.pageHeader}>
      <button type="button" className={styles.backButton} onClick={goBack} aria-label="Назад">
        <ChevronLeftIcon size={24} strokeWidth={2.2} />
      </button>
      <div className={styles.pageHeaderText}>
        <h1 className={styles.pageTitle}>{title}</h1>
        {subtitle && <p className={styles.pageSubtitle}>{subtitle}</p>}
      </div>
    </header>
  );
}

export function LargeHeader({ title, subtitle }) {
  return (
    <header>
      <h1 className={styles.largeTitle}>{title}</h1>
      {subtitle && <p className={styles.largeSubtitle}>{subtitle}</p>}
    </header>
  );
}
