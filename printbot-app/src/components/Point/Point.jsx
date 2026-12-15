"use client";

import Link from "next/link";

import PageHeader from "@/components/ui/PageHeader";
import { LoadState } from "@/components/ui/Bits";
import { AlertIcon } from "@/components/ui/Icons";
import { useApi } from "@/hooks/useApi";

import styles from "./Point.module.scss";

const peopleWord = (n) => {
  if (n % 10 === 1 && n % 100 !== 11) return `${n} задание`;
  if (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) return `${n} задания`;
  return `${n} заданий`;
};

export default function Point() {
  const { data: p, error, loading, reload } = useApi("/point", { refreshMs: 15000 });

  if (!p) {
    return (
      <main className="app-screen">
        <div className="screen">
          <PageHeader title="Точка печати" />
          <LoadState loading={loading} error={error} onRetry={reload} />
        </div>
      </main>
    );
  }

  const state = p.paused ? "На паузе" : p.online ? "Работает" : "Не печатает";
  const warning = p.paused
    ? { title: "Точка временно не работает", text: "Админ поставил точку на паузу. Файлы можно загрузить, напечатать — чуть позже." }
    : !p.online
      ? { title: p.statusText || "Нет связи с принтером", text: "Печать сейчас недоступна, листы не списываются. Статус обновится сам." }
      : p.lastError
        ? { title: "Сегодня была ошибка печати", text: `${p.lastError}. Листы за неудачные задания вернулись в лимит.` }
        : null;

  return (
    <main className="app-screen">
      <div className="screen">
        <PageHeader title="Точка печати" />

        <section className={`card ${styles.main}`}>
          <p className={`${styles.state} ${p.online && !p.paused ? "" : styles.stateOff}`}>
            <span className={styles.dot} />
            {state}
          </p>
          <h2 className={styles.name}>{p.name}</h2>
          {p.location && <p className={styles.text}>{p.location}</p>}
          {p.hours && <p className={styles.text}>{p.hours}</p>}
          <p className={styles.updated}>Обновляется автоматически</p>
        </section>

        <div className="grid grid--2">
          <div className={`card ${styles.tile}`}>
            <span className={styles.tileLabel}>Очередь</span>
            <span className={styles.tileValue}>{p.queue ? peopleWord(p.queue) : "Пусто"}</span>
            <span className={styles.tileNote}>{!p.online ? "Печать не идёт" : p.queue ? `Ожидание ≈ ${p.waitMinutes} мин.` : "Печать начнётся сразу"}</span>
          </div>
          <div className={`card ${styles.tile}`}>
            <span className={styles.tileLabel}>Принтер</span>
            <span className={`${styles.tileValue} ${p.online && !p.paused ? styles.ok : styles.warn}`}>
              {p.paused ? "Пауза" : p.printerReady ? "Без ошибок" : "Не готов"}
            </span>
            <span className={styles.tileNote}>{p.dryRun ? "Тестовый режим, без печати" : "Чёрно-белая, одна сторона"}</span>
          </div>
          <div className={`card ${styles.tile} ${styles.tileWide}`}>
            <span className={styles.tileLabel}>Сегодня напечатано</span>
            <span className={styles.tileValue}>{p.printedToday.sheets} листов</span>
            <span className={styles.tileNote}>студентов: {p.printedToday.students}</span>
          </div>
        </div>

        {warning && (
          <section className={styles.warning} role="note">
            <AlertIcon size={22} className={styles.warningIcon} />
            <div>
              <p className={styles.warningTitle}>{warning.title}</p>
              <p className={styles.warningText}>{warning.text}</p>
            </div>
          </section>
        )}

        <div className="spacer" />

        <div className="bottom-action">
          <Link href="/upload" className={styles.upload}>
            Загрузить файл
          </Link>
        </div>
      </div>
    </main>
  );
}
