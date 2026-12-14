"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import PageHeader from "@/components/ui/PageHeader";
import { FileBadge, LoadState, Progress } from "@/components/ui/Bits";
import { UploadIcon } from "@/components/ui/Icons";
import { useApi } from "@/hooks/useApi";
import { api, uploadFile } from "@/lib/api";

import styles from "./Upload.module.scss";

const MAX_MB = 20;
const ACCEPT =
  ".pdf,.doc,.docx,.odt,.rtf,.txt,.ppt,.pptx,.odp,.xls,.xlsx,.ods,.jpg,.jpeg,.png,.webp,.bmp,.gif,.tif,.tiff,image/*,application/pdf";

const rules = [
  { label: "Формат", value: "PDF, Word, фото" },
  { label: "Размер", value: `до ${MAX_MB} МБ` },
  { label: "Страниц", value: "до 100" },
];

const formatSize = (bytes) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} МБ` : `${Math.max(1, Math.round(bytes / 1024))} КБ`;

const pagesWord = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} страница`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} страницы`;
  return `${n} страниц`;
};

export default function Upload() {
  const router = useRouter();
  const inputRef = useRef(null);
  const files = useApi("/files");
  // Текущая загрузка: { name, size, progress, phase: "upload" | "convert", error }
  const [current, setCurrent] = useState(null);

  const start = async (file) => {
    if (!file) return;
    if (file.size > MAX_MB * 1024 * 1024) {
      setCurrent({ name: file.name, size: file.size, error: `${formatSize(file.size)} — больше лимита ${MAX_MB} МБ`, hint: "Сожмите картинки или сохраните файл в PDF и загрузите снова." });
      return;
    }
    setCurrent({ name: file.name, size: file.size, progress: 0, phase: "upload" });
    try {
      const saved = await uploadFile(file, (p) =>
        setCurrent((c) => c && { ...c, progress: p, phase: p >= 1 ? "convert" : "upload" }),
      );
      router.push(`/print-settings?file=${saved.id}`);
    } catch (e) {
      setCurrent({ name: file.name, size: file.size, error: e.message });
    }
  };

  const remove = async (id) => {
    files.setData((d) => d && { files: d.files.filter((f) => f.id !== id) });
    try {
      await api(`/files/${id}`, { method: "DELETE" });
    } catch {
      files.reload();
    }
  };

  const busy = current && !current.error;

  return (
    <main className="app-screen">
      <div className="screen">
        <PageHeader title="Загрузка файла" />

        <button type="button" className={styles.dropzone} onClick={() => inputRef.current?.click()} disabled={busy}>
          <UploadIcon size={36} />
          <span className={styles.dropTitle}>{busy ? "Загружаем…" : "Выбрать файл"}</span>
          <span className={styles.dropHint}>Или перешлите файл боту в чат — он появится здесь</span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          hidden
          onChange={(e) => {
            start(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        <div className="grid grid--3">
          {rules.map((r) => (
            <div key={r.label} className={`card ${styles.rule}`}>
              <span className={styles.ruleLabel}>{r.label}</span>
              <span className={styles.ruleValue}>{r.value}</span>
            </div>
          ))}
        </div>

        {current && (
          <article className={`card ${styles.file} ${current.error ? styles.fileError : ""}`} aria-live="polite">
            <div className={`${styles.fileRow} ${current.error ? styles.fileRowTop : ""}`}>
              <FileBadge name={current.name} />
              <div className={styles.fileInfo}>
                <p className={styles.fileName}>{current.name}</p>
                {current.error ? (
                  <>
                    <p className={styles.errorText}>{current.error}</p>
                    {current.hint && <p className={styles.errorHint}>{current.hint}</p>}
                  </>
                ) : (
                  <p className={styles.fileMeta}>
                    {formatSize(current.size)} ·{" "}
                    {current.phase === "convert" ? "переводим в PDF…" : `загружено ${Math.round(current.progress * 100)}%`}
                  </p>
                )}
              </div>
            </div>
            {!current.error && <Progress value={current.progress * 100} height={6} />}
          </article>
        )}

        <h2 className={styles.sectionTitle}>Готовы к печати</h2>

        {files.loading || (files.error && !files.data) ? (
          <LoadState loading={files.loading} error={files.error} onRetry={files.reload} />
        ) : files.data.files.length ? (
          <ul className="stack stack--md">
            {files.data.files.map((f) => (
              <li key={f.id} className={`card ${styles.file}`}>
                <div className={styles.fileRow}>
                  <FileBadge name={f.name} />
                  <Link href={`/print-settings?file=${f.id}`} className={styles.fileLink}>
                    <span className={styles.fileName}>{f.name}</span>
                    <span className={styles.fileMeta}>
                      {pagesWord(f.pages)} · {f.source === "bot" ? "из чата с ботом" : f.date}
                    </span>
                  </Link>
                  <button type="button" className={styles.remove} onClick={() => remove(f.id)} aria-label={`Удалить ${f.name}`}>
                    Удалить
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className={`card ${styles.empty}`}>Пока пусто. Файлы хранятся сутки, после печати удаляются сразу.</p>
        )}
      </div>
    </main>
  );
}
