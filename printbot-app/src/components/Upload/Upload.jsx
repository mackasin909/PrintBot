"use client";

import { useRef } from "react";
import Link from "next/link";

import PageHeader from "@/components/ui/PageHeader";
import { FileBadge, Progress } from "@/components/ui/Bits";
import { CheckCircleIcon, UploadIcon } from "@/components/ui/Icons";

import styles from "./Upload.module.scss";

const rules = [
  { label: "Формат", value: "PDF, DOCX" },
  { label: "Размер", value: "до 20 МБ" },
  { label: "Страниц", value: "до 100" },
];

export default function Upload() {
  const inputRef = useRef(null);

  return (
    <main className="app-screen">
      <div className="screen">
        <PageHeader title="Загрузка файла" />

        <button type="button" className={styles.dropzone} onClick={() => inputRef.current?.click()}>
          <UploadIcon size={36} />
          <span className={styles.dropTitle}>Выбрать файл</span>
          <span className={styles.dropHint}>С телефона или из чата Telegram</span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          hidden
        />

        <div className="grid grid--3">
          {rules.map((r) => (
            <div key={r.label} className={`card ${styles.rule}`}>
              <span className={styles.ruleLabel}>{r.label}</span>
              <span className={styles.ruleValue}>{r.value}</span>
            </div>
          ))}
        </div>

        <h2 className={styles.sectionTitle}>Файлы</h2>

        <div className="stack stack--md">
          <article className={`card ${styles.file}`}>
            <div className={styles.fileRow}>
              <FileBadge type="pdf" />
              <div className={styles.fileInfo}>
                <p className={styles.fileName}>Статистика_лекция_5.pdf</p>
                <p className={styles.fileMeta}>2,4 МБ · 12 страниц · загружено</p>
              </div>
              <CheckCircleIcon size={24} className={styles.ok} />
            </div>
            <Progress value={100} height={6} />
          </article>

          <article className={`card ${styles.file} ${styles.fileError}`}>
            <div className={`${styles.fileRow} ${styles.fileRowTop}`}>
              <FileBadge type="docx" />
              <div className={styles.fileInfo}>
                <p className={styles.fileName}>Диплом_с_фото.docx</p>
                <p className={styles.errorText}>34 МБ — больше лимита 20 МБ</p>
                <p className={styles.errorHint}>Сожмите картинки или сохраните файл в PDF и загрузите снова.</p>
              </div>
            </div>
          </article>
        </div>

        <div className="spacer" />

        <div className="bottom-action">
          <Link href="/print-settings" className={styles.next}>
            Далее: настройки печати
          </Link>
        </div>
      </div>
    </main>
  );
}
