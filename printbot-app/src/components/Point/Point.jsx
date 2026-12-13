import Link from "next/link";

import PageHeader from "@/components/ui/PageHeader";
import { Progress } from "@/components/ui/Bits";
import { AlertIcon } from "@/components/ui/Icons";
import { printPoint } from "@/data/mock";

import styles from "./Point.module.scss";

export default function Point() {
  const { paper, queue, printedToday } = printPoint;

  return (
    <main className="app-screen">
      <div className="screen">
        <PageHeader title="Точка печати" />

        <section className={`card ${styles.main}`}>
          <p className={styles.state}>
            <span className={styles.dot} />
            Работает
          </p>
          <h2 className={styles.name}>{printPoint.name}</h2>
          <p className={styles.text}>{printPoint.location}</p>
          <p className={styles.text}>{printPoint.hours}</p>
          <p className={styles.updated}>{printPoint.updated}</p>
        </section>

        <div className="grid grid--2">
          <div className={`card ${styles.tile}`}>
            <span className={styles.tileLabel}>Бумага</span>
            <span className={styles.tileValue}>{paper.label}</span>
            <Progress value={paper.percent} color="#16A34A" height={6} className={styles.tileBar} />
            <span className={styles.tileNote}>≈ {paper.sheets} листов</span>
          </div>
          <div className={`card ${styles.tile}`}>
            <span className={styles.tileLabel}>Очередь</span>
            <span className={styles.tileValue}>{queue.people} человека</span>
            <span className={styles.tileNote}>Ожидание ≈ {queue.waitMinutes} минуты</span>
          </div>
          <div className={`card ${styles.tile}`}>
            <span className={styles.tileLabel}>Принтер</span>
            <span className={`${styles.tileValue} ${styles.ok}`}>Без ошибок</span>
            <span className={styles.tileNote}>Чёрно-белая печать</span>
          </div>
          <div className={`card ${styles.tile}`}>
            <span className={styles.tileLabel}>Сегодня напечатано</span>
            <span className={styles.tileValue}>{printedToday.sheets} листов</span>
            <span className={styles.tileNote}>{printedToday.students} студентов</span>
          </div>
        </div>

        <section className={styles.warning} role="note">
          <AlertIcon size={22} className={styles.warningIcon} />
          <div>
            <p className={styles.warningTitle}>Так выглядит предупреждение</p>
            <p className={styles.warningText}>
              «Бумага заканчивается, скоро пополним» или «Точка временно не работает». Файлы в это время не
              принимаются.
            </p>
          </div>
        </section>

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
