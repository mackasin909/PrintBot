import styles from "./ui.module.scss";

// Подпись формата по имени файла: «Курсовая.docx» -> DOCX. После загрузки всё равно печатается PDF.
export function fileType(name = "") {
  const ext = name.split(".").pop();
  return ext && ext !== name ? ext.slice(0, 4).toLowerCase() : "pdf";
}

export function FileBadge({ type = "pdf", name }) {
  const t = name ? fileType(name) : type;
  return (
    <span className={`${styles.fileBadge} ${t === "pdf" ? styles.fileBadgePdf : styles.fileBadgeDocx}`}>
      {t.toUpperCase()}
    </span>
  );
}

export function Progress({ value, max = 100, color, trackColor, height, className = "" }) {
  const percent = max ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div
      className={`${styles.progress} ${className}`}
      style={{ background: trackColor, height }}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <div className={styles.progressFill} style={{ width: `${percent}%`, background: color }} />
    </div>
  );
}

const statusText = {
  done: "Готово",
  cancelled: "Отменено",
  error: "Ошибка",
  queued: "В очереди",
  printing: "Печатается",
};

export function StatusLabel({ status }) {
  return <span className={`${styles.status} ${styles[`status_${status}`] || ""}`}>{statusText[status] || status}</span>;
}

// Загрузка / ошибка вместо содержимого экрана.
export function LoadState({ loading, error, onRetry, dark = false }) {
  if (loading) {
    return (
      <div className={`${styles.loadState} ${dark ? styles.loadStateDark : ""}`} role="status">
        <span className={styles.spinner} aria-hidden="true" />
        <span>Загружаем…</span>
      </div>
    );
  }
  if (!error) return null;
  return (
    <div className={`${styles.loadState} ${dark ? styles.loadStateDark : ""}`} role="alert">
      <p className={styles.loadTitle}>{error.code === "forbidden" ? "Нет доступа" : "Не получилось загрузить"}</p>
      <p className={styles.loadText}>{error.message}</p>
      {onRetry && error.code !== "no_telegram" && error.code !== "forbidden" && (
        <button type="button" className={styles.retry} onClick={onRetry}>
          Повторить
        </button>
      )}
    </div>
  );
}

export function Skeleton({ height = 20, width = "100%", className = "" }) {
  return <span className={`${styles.skeleton} ${className}`} style={{ height, width }} aria-hidden="true" />;
}
