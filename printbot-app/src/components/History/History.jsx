"use client";

import { useState } from "react";

import TabBar from "@/components/ui/TabBar";
import { LargeHeader } from "@/components/ui/PageHeader";
import { FileBadge, StatusLabel } from "@/components/ui/Bits";
import { formatPrice, history } from "@/data/mock";

import styles from "./History.module.scss";

const filters = [
  { id: "all", label: "Все" },
  { id: "free", label: "Бесплатно" },
  { id: "paid", label: "Платно" },
];

export default function History() {
  const [filter, setFilter] = useState("all");

  const items = history.filter((f) => {
    if (filter === "free") return f.price === 0;
    if (filter === "paid") return f.price > 0;
    return true;
  });

  return (
    <main className="app-screen">
      <div className="screen screen--with-tabbar">
        <LargeHeader title="История" />

        <div className={styles.filters} role="tablist">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={`${styles.chip} ${filter === f.id ? styles.chipOn : ""}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <ul className={`card ${styles.list}`}>
          {items.map((file) => (
            <li key={file.id} className={styles.row}>
              <FileBadge type={file.type} />
              <div className={styles.info}>
                <p className={styles.name}>{file.name}</p>
                <p className={styles.meta}>
                  {file.date} · {file.sheets}
                  {file.note && ` · ${file.note}`}
                </p>
              </div>
              <div className={styles.side}>
                <StatusLabel status={file.status} />
                <span className={styles.price}>{formatPrice(file.price)}</span>
              </div>
            </li>
          ))}
          {items.length === 0 && <li className={styles.empty}>Здесь пока пусто</li>}
        </ul>

        <p className={styles.footnote}>
          Файлы удаляются сразу после печати. Чтобы напечатать снова, загрузите файл ещё раз.
        </p>
      </div>

      <TabBar />
    </main>
  );
}
