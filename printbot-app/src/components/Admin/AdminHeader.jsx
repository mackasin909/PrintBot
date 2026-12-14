import Link from "next/link";

import AdminTabs from "./AdminTabs";
import styles from "./Admin.module.scss";

// Шапка админки: заголовок, переключатель в режим студента и вкладки разделов.
export default function AdminHeader({ title }) {
  return (
    <>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Админ</p>
          <h1 className={styles.title}>{title}</h1>
        </div>
        <Link href="/" className={styles.modeSwitch}>
          Режим студента
        </Link>
      </header>
      <AdminTabs />
    </>
  );
}
