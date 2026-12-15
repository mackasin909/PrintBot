"use client";

import { useState } from "react";
import Link from "next/link";

import PageHeader from "@/components/ui/PageHeader";
import { FileBadge, LoadState } from "@/components/ui/Bits";
import { AlertIcon, CheckCircleIcon, PrinterIcon } from "@/components/ui/Icons";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";

import styles from "./PrintStatus.module.scss";

const FINAL = new Set(["done", "failed", "cancelled"]);

function copiesWord(n) {
  if (n === 1) return "1 копия";
  if (n >= 2 && n <= 4) return `${n} копии`;
  return `${n} копий`;
}

export default function PrintStatus({ jobId }) {
  const [finished, setFinished] = useState(false);
  const job = useApi(jobId ? `/jobs/${jobId}` : null, { refreshMs: finished ? undefined : 2000 });
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState(null);

  const raw = job.data?.rawStatus;
  if (raw && FINAL.has(raw) && !finished) setFinished(true);

  const cancel = async () => {
    setCancelling(true);
    setError(null);
    try {
      await api(`/jobs/${jobId}/cancel`, { method: "POST" });
      job.reload();
    } catch (e) {
      setError(e.message);
    }
    setCancelling(false);
  };

  if (!jobId) {
    return (
      <Shell>
        <LoadState error={{ message: "Задание не найдено." }} />
      </Shell>
    );
  }
  if (!job.data) {
    return (
      <Shell>
        <LoadState loading={job.loading} error={job.error} onRetry={job.reload} />
      </Shell>
    );
  }

  const j = job.data;
  const view = {
    queued: {
      icon: <PrinterIcon size={36} />,
      tone: styles.toneWait,
      title: j.paused ? "Точка на паузе" : j.printerReady === false ? "Ждём принтер" : j.ahead ? `В очереди: перед вами ${j.ahead}` : "Отправляем на принтер…",
      text: j.paused
        ? "Задание напечатается, как только точку включат. Можно отменить — листы вернутся в лимит."
        : j.printerReady === false
          ? `${j.statusText}. Напечатаем, когда он заработает. Можно отменить — листы вернутся в лимит.`
        : "Подойдите к принтеру — печать начнётся автоматически.",
    },
    printing: {
      icon: <PrinterIcon size={36} />,
      tone: styles.toneWait,
      title: "Печатается",
      text:
        j.printerReady === false
          ? `${j.statusText}. Если это не исправят за минуту, печать отменится и листы вернутся в лимит.`
          : "Принтер печатает ваш файл. Не уходите, пока не увидите «Готово».",
    },
    done: {
      icon: <CheckCircleIcon size={40} />,
      tone: styles.toneOk,
      title: "Готово!",
      text: "Заберите листы из принтера. Сам файл уже удалён с сервера.",
    },
    failed: {
      icon: <AlertIcon size={36} />,
      tone: styles.toneError,
      title: "Не напечаталось",
      text: `${j.error ? `${j.error}. ` : ""}Листы вернулись в лимит, файл остался в списке загруженных.`,
    },
    cancelled: {
      icon: <AlertIcon size={36} />,
      tone: styles.toneMuted,
      title: "Печать отменена",
      text: "Листы вернулись в лимит. Файл остался в списке загруженных.",
    },
  }[raw] || { icon: null, tone: "", title: raw, text: "" };

  return (
    <Shell>
      <section className={`card ${styles.file}`}>
        <FileBadge name={j.name} />
        <div className={styles.fileInfo}>
          <p className={styles.fileName}>{j.name}</p>
          <p className={styles.fileMeta}>
            стр. {j.pages} · {copiesWord(j.copies)} · {j.sheets} · бесплатно
          </p>
        </div>
      </section>

      <section className={`card ${styles.statusCard}`} aria-live="polite">
        <span className={`${styles.icon} ${view.tone} ${raw === "printing" || raw === "queued" ? styles.pulse : ""}`}>
          {view.icon}
        </span>
        <h2 className={styles.title}>{view.title}</h2>
        <p className={styles.text}>{view.text}</p>

        {error && <p className={styles.error}>{error}</p>}

        {raw === "queued" && (
          <button type="button" className={styles.cancel} onClick={cancel} disabled={cancelling}>
            {cancelling ? "Отменяем…" : "Отменить печать"}
          </button>
        )}
      </section>

      <div className="spacer" />

      {FINAL.has(raw) && (
        <div className="bottom-action">
          <Link href={raw === "done" ? "/" : "/upload"} className={styles.primary}>
            {raw === "done" ? "На главную" : "К файлам"}
          </Link>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }) {
  return (
    <main className="app-screen">
      <div className="screen">
        <PageHeader title="Печать" backHref="/" />
        {children}
      </div>
    </main>
  );
}
