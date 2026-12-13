import styles from "./ui.module.scss";

export function FileBadge({ type }) {
  const isPdf = type === "pdf";
  return (
    <span className={`${styles.fileBadge} ${isPdf ? styles.fileBadgePdf : styles.fileBadgeDocx}`}>
      {isPdf ? "PDF" : "DOCX"}
    </span>
  );
}

export function Progress({ value, max = 100, color, trackColor, height, className = "" }) {
  const percent = Math.max(0, Math.min(100, (value / max) * 100));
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
};

export function StatusLabel({ status }) {
  return <span className={`${styles.status} ${styles[`status_${status}`]}`}>{statusText[status]}</span>;
}
