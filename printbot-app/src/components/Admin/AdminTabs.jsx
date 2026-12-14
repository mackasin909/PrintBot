"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import styles from "./Admin.module.scss";

const tabs = [
  { href: "/admin", label: "Обзор" },
  { href: "/admin/users", label: "Пользователи" },
  { href: "/admin/ads", label: "Реклама" },
];

export default function AdminTabs() {
  const pathname = usePathname();

  return (
    <nav className={styles.segmented} aria-label="Разделы админки">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`${styles.segment} ${active ? styles.segmentOn : ""}`}
            aria-current={active ? "page" : undefined}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
