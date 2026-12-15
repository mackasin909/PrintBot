"use client";

import Link from "next/link";

import { FileIcon, GiftIcon, PrinterIcon, UploadIcon } from "@/components/ui/Icons";
import { LoadState, Progress, Skeleton, StatusLabel } from "@/components/ui/Bits";
import TabBar from "@/components/ui/TabBar";
import { useApi } from "@/hooks/useApi";

import HomeGreeting from "./HomeGreeting";
import styles from "./Home.module.scss";

function pointText(point) {
  if (point.paused) return "На паузе · печать временно недоступна";
  if (!point.online) return point.statusText || "Нет связи с принтером";
  return point.queue ? `Работает · в очереди ${point.queue}` : "Работает · очереди нет";
}

export default function Home() {
  const { data, error, loading, reload } = useApi("/me", { refreshMs: 10000 });
  const today = data?.limits.today;
  const week = data?.limits.week;
  const bonus = data?.limits.bonus ?? 0;
  const point = data?.point;
  const pointOk = point && point.online && !point.paused;

  return (
    <main className="app-screen">
      <div className="screen screen--with-tabbar">
        <HomeGreeting isAdmin={data?.user.isAdmin} />

        {error && !data ? (
          <LoadState error={error} onRetry={reload} />
        ) : (
          <>
            <Link href="/point" className={`card ${styles.printerCard}`}>
              <span className={styles.printerIcon}>
                <PrinterIcon size={22} />
              </span>
              <span className={styles.printerInfo}>
                <span className={styles.printerName}>{point ? point.name : <Skeleton width={140} />}</span>
                <span className={styles.printerDescription}>{point ? pointText(point) : <Skeleton width={180} height={14} />}</span>
              </span>
              {point && (
                <span className={pointOk ? styles.onlineBadge : styles.offlineBadge}>
                  {pointOk ? "Онлайн" : point.paused ? "Пауза" : "Не печатает"}
                </span>
              )}
            </Link>

            <section className={`card ${styles.limitCard}`}>
              <div className={styles.limitHeader}>
                <p className={styles.limitLabel}>Бесплатно сегодня</p>
                <Link href="/limits" className={styles.limitLink}>
                  Мои лимиты
                </Link>
              </div>

              {today ? (
                <>
                  <p className={styles.limitValue}>
                    <span>{today.left}</span>
                    из {today.total} листов осталось
                    {bonus > 0 && <em className={styles.limitBonus}>+{bonus} бонус</em>}
                  </p>
                  <Progress value={today.left} max={today.total} />
                  <p className={styles.limitFooter}>
                    За неделю: {week.used} из {week.total} · обновится в 00:00
                  </p>
                </>
              ) : (
                <>
                  <Skeleton height={38} width={200} />
                  <Skeleton height={8} />
                </>
              )}
            </section>

            {data?.user.isBlocked && (
              <p className={styles.blocked}>Доступ к печати ограничен. Напишите в поддержку в разделе «Помощь».</p>
            )}

            <Link href="/upload" className={styles.uploadButton}>
              <span className={styles.uploadIcon}>
                <UploadIcon size={24} />
              </span>
              <span className={styles.uploadText}>
                <span className={styles.uploadTitle}>Загрузить файл</span>
                <span className={styles.uploadHint}>Документ или фото — переведём в PDF</span>
              </span>
            </Link>

            <Link href="/friends" className={styles.bonus}>
              <GiftIcon size={22} className={styles.bonusIcon} />
              <p>
                <b>+10 листов</b> за каждого друга, который напечатает первый файл
              </p>
            </Link>

            {data && !loading && (
              <section className={styles.recent}>
                <div className={styles.sectionHeader}>
                  <h2 className={styles.sectionTitle}>Недавние печати</h2>
                  <Link href="/history" className={styles.sectionLink}>
                    Все
                  </Link>
                </div>

                {data.recent.length ? (
                  <ul className={`card ${styles.fileList}`}>
                    {data.recent.map((job) => (
                      <li key={job.id}>
                        <Link href={`/print?job=${job.id}`} className={styles.fileRow}>
                          <FileIcon size={22} className={styles.fileIcon} />
                          <div className={styles.fileInfo}>
                            <p className={styles.fileName}>{job.name}</p>
                            <p className={styles.fileMeta}>
                              {job.date} · {job.sheets}
                            </p>
                          </div>
                          <StatusLabel status={job.status} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={`card ${styles.empty}`}>Вы ещё ничего не печатали. Загрузите первый файл!</p>
                )}
              </section>
            )}
          </>
        )}
      </div>

      <TabBar />
    </main>
  );
}
