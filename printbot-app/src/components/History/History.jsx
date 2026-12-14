"use client";

import { useState } from "react";

import TabBar from "@/components/ui/TabBar";
import { LargeHeader } from "@/components/ui/PageHeader";
import { FileBadge, LoadState, StatusLabel } from "@/components/ui/Bits";
import { PAID_PRINTING } from "@/config/features";
import { formatPrice } from "@/data/mock";
import { useApi } from "@/hooks/useApi";

import styles from "./History.module.scss";

const filters = PAID_PRINTING
  ? [
      { id: "all", label: "Все" },
      { id: "free", label: "Бесплатно" },
      { id: "paid", label: "Платно" },
    ]
  : [
      { id: "all", label: "Все" },
      { id: "done", label: "Напечатано" },
      { id: "problems", label: "Не напечатано" },
    ];

export default function History() {
  const [filter, setFilter] = useState("all");
  const { data, error, loading, reload } = useApi("/history");

  const items = (data?.items || []).filter((f) => {
    if (filter === "free") return f.mode === "free";
    if (filter === "paid") return f.mode === "paid";
    if (filter === "done") return f.status === "done";
    if (filter === "problems") return f.status === "error" || f.status === "cancelled";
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

        {!data ? (
          <LoadState loading={loading} error={error} onRetry={reload} />
        ) : (
        <ul className={`card ${styles.list}`}>
          {items.map((file) => (
            <li key={file.id} className={styles.row}>
              <FileBadge name={file.name} />
              <div className={styles.info}>
                <p className={styles.name}>{file.name}</p>
                <p className={styles.meta}>
                  {file.date} · {file.sheets}
                  {file.note && ` · ${file.note}`}
                </p>
              </div>
              <div className={styles.side}>
                <StatusLabel status={file.status} />
                {PAID_PRINTING && <span className={styles.price}>{formatPrice(file.price)}</span>}
              </div>
            </li>
          ))}
          {items.length === 0 && <li className={styles.empty}>Здесь пока пусто</li>}
        </ul>
        )}

        <p className={styles.footnote}>
          Файлы удаляются сразу после печати. Чтобы напечатать снова, загрузите файл ещё раз.
        </p>
      </div>

      <TabBar />
    </main>
  );
}
