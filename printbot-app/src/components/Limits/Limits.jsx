"use client";

import Link from "next/link";

import PageHeader from "@/components/ui/PageHeader";
import { LoadState, Progress } from "@/components/ui/Bits";
import { PAID_PRINTING } from "@/config/features";
import { useApi } from "@/hooks/useApi";

import styles from "./Limits.module.scss";

export default function Limits() {
  const { data, error, loading, reload } = useApi("/limits");

  if (!data) {
    return (
      <main className="app-screen">
        <div className="screen">
          <PageHeader title="Мои лимиты" />
          <LoadState loading={loading} error={error} onRetry={reload} />
        </div>
      </main>
    );
  }

  const { today, week, bonus, chart, rules } = data;
  const max = Math.max(...chart.map((d) => d.value), 1);

  return (
    <main className="app-screen">
      <div className="screen">
        <PageHeader title="Мои лимиты" />

        <section className={`card ${styles.card}`}>
          <div className={styles.limit}>
            <div className={styles.limitHead}>
              <h2 className={styles.limitTitle}>Сегодня</h2>
              <p className={styles.limitValue}>
                <b>{today.left}</b> из {today.total} осталось
              </p>
            </div>
            <Progress value={today.left} max={today.total} height={10} />
            <p className={styles.note}>
              {week.left < today.total && week.left === today.left
                ? "Упирается в недельный лимит · обновится в понедельник"
                : "Обновится в 00:00"}
            </p>
          </div>

          <div className={styles.divider} />

          <div className={styles.limit}>
            <div className={styles.limitHead}>
              <h2 className={styles.limitTitle}>Эта неделя</h2>
              <p className={styles.limitValue}>
                <b>{week.left}</b> из {week.total} осталось
              </p>
            </div>
            <Progress value={week.left} max={week.total} height={10} />
            <p className={styles.note}>Обновится в понедельник</p>
          </div>
        </section>

        <section className={styles.bonus}>
          <div>
            <p className={styles.bonusLabel}>Бонусные листы за друзей</p>
            <p className={styles.bonusValue}>+{bonus}</p>
            <p className={styles.bonusNote}>Тратятся после дневного лимита</p>
          </div>
          <Link href="/friends" className={styles.invite}>
            Пригласить
          </Link>
        </section>

        <section className={`card ${styles.card}`}>
          <h2 className={styles.cardTitle}>Печать за 7 дней</h2>
          <div className={styles.chart} role="img" aria-label={chart.map((d) => `${d.day}: ${d.value}`).join(", ")}>
            {chart.map((d) => (
              <div key={d.day} className={styles.col}>
                <span className={styles.colValue}>{d.value}</span>
                <span
                  className={`${styles.bar} ${d.value === 0 ? styles.barEmpty : ""}`}
                  style={{ height: d.value ? `${Math.round((d.value / max) * 96)}px` : undefined }}
                />
                <span className={styles.colDay}>{d.day}</span>
              </div>
            ))}
          </div>
        </section>

        <section className={`card ${styles.card}`}>
          <h2 className={styles.cardTitle}>Как работают лимиты</h2>
          <ul className={styles.rules}>
            <li>
              Бесплатно: {rules.day} листов в день и {rules.week} в неделю.
            </li>
            <li>Бонусные листы за друзей тратятся, когда дневной лимит закончился, и не сгорают.</li>
            {PAID_PRINTING && <li>Платная печать без рекламы в лимит не входит.</li>}
            <li>Если печать сорвалась, листы возвращаются автоматически.</li>
            <li>
              Файл до {rules.maxMb} МБ и до {rules.maxPages} страниц.
            </li>
          </ul>
        </section>
      </div>
    </main>
  );
}
