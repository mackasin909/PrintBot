import Link from "next/link";

import { FileIcon, GiftIcon, PrinterIcon, UploadIcon } from "@/components/ui/Icons";
import { Progress, StatusLabel } from "@/components/ui/Bits";
import TabBar from "@/components/ui/TabBar";
import { formatPrice, history, limits, printPoint } from "@/data/mock";

import HomeGreeting from "./HomeGreeting";

import styles from "./Home.module.scss";

export default function Home() {
  const recent = history.slice(0, 2);
  const { today, week } = limits;

  return (
    <main className="app-screen">
      <div className="screen screen--with-tabbar">
        <HomeGreeting />

        <Link href="/point" className={`card ${styles.printerCard}`}>
          <span className={styles.printerIcon}>
            <PrinterIcon size={22} />
          </span>
          <span className={styles.printerInfo}>
            <span className={styles.printerName}>{printPoint.name}</span>
            <span className={styles.printerDescription}>
              Работает · бумага есть · очередь {printPoint.queue.people}
            </span>
          </span>
          <span className={styles.onlineBadge}>Онлайн</span>
        </Link>

        <section className={`card ${styles.limitCard}`}>
          <div className={styles.limitHeader}>
            <p className={styles.limitLabel}>Бесплатно сегодня</p>
            <Link href="/limits" className={styles.limitLink}>
              Мои лимиты
            </Link>
          </div>

          <p className={styles.limitValue}>
            <span>{today.left}</span>
            из {today.total} листов осталось
          </p>

          <Progress value={today.left} max={today.total} />

          <p className={styles.limitFooter}>
            За неделю: {week.total - week.left} из {week.total} · обновится завтра в 00:00
          </p>
        </section>

        <Link href="/upload" className={styles.uploadButton}>
          <span className={styles.uploadIcon}>
            <UploadIcon size={24} />
          </span>
          <span className={styles.uploadText}>
            <span className={styles.uploadTitle}>Загрузить файл</span>
            <span className={styles.uploadHint}>PDF или DOCX, до 20 МБ</span>
          </span>
        </Link>

        <Link href="/friends" className={styles.bonus}>
          <GiftIcon size={22} className={styles.bonusIcon} />
          <p>
            <b>+10 листов</b> за каждого друга, который напечатает первый файл
          </p>
        </Link>

        <section className={styles.recent}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Недавние файлы</h2>
            <Link href="/history" className={styles.sectionLink}>
              Все
            </Link>
          </div>

          <ul className={`card ${styles.fileList}`}>
            {recent.map((file) => (
              <li key={file.id} className={styles.fileRow}>
                <FileIcon size={22} className={styles.fileIcon} />
                <div className={styles.fileInfo}>
                  <p className={styles.fileName}>{file.name}</p>
                  <p className={styles.fileMeta}>
                    {file.date} · {file.sheets} · {file.price ? formatPrice(file.price) : "бесплатно"}
                  </p>
                </div>
                <StatusLabel status={file.status} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <TabBar />
    </main>
  );
}
