"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import PageHeader from "@/components/ui/PageHeader";
import { FileBadge } from "@/components/ui/Bits";
import { ScanIcon } from "@/components/ui/Icons";
import { printPoint } from "@/data/mock";

import styles from "./PrintQr.module.scss";

const START_SECONDS = 9 * 60 + 42;

// Сетка 5×5 для иллюстрации QR: 1 — тёмный модуль, 2 — синий центр
const qr = [
  [1, 0, 1, 1, 1],
  [0, 1, 0, 1, 0],
  [1, 1, 2, 0, 1],
  [0, 1, 0, 1, 1],
  [1, 0, 1, 0, 1],
];

const format = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function PrintQr() {
  const [left, setLeft] = useState(START_SECONDS);

  useEffect(() => {
    const id = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, []);

  const scan = () => {
    const tg = window.Telegram?.WebApp;
    if (tg?.showScanQrPopup) {
      tg.showScanQrPopup({ text: "Наведите камеру на QR на принтере" }, () => true);
    }
  };

  return (
    <main className="app-screen">
      <div className="screen">
        <PageHeader title="Печать" backHref="/print-settings" />

        <section className={`card ${styles.file}`}>
          <FileBadge type="pdf" />
          <div className={styles.fileInfo}>
            <p className={styles.fileName}>Статистика_лекция_5.pdf</p>
            <p className={styles.fileMeta}>12 листов · 1 копия · бесплатно</p>
          </div>
        </section>

        <section className={`card ${styles.qrCard}`}>
          <div className={styles.qr} aria-hidden="true">
            {qr.flat().map((cell, i) => (
              <span key={i} className={cell === 2 ? styles.qrAccent : cell ? styles.qrDot : undefined} />
            ))}
          </div>

          <h2 className={styles.title}>Отсканируйте QR на принтере</h2>
          <p className={styles.text}>
            Подойдите к точке «{printPoint.name}». Файл ждёт вас ещё <b>{format(left)}</b>, потом удалится.
          </p>

          <button type="button" className={styles.scan} onClick={scan}>
            <ScanIcon size={22} />
            Сканировать QR
          </button>

          <Link href="/" className={styles.cancel}>
            Отменить печать
          </Link>
        </section>
      </div>
    </main>
  );
}
