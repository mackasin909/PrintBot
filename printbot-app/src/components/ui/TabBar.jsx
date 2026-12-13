"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ClockIcon, HelpIcon, HomeIcon, UsersIcon } from "./Icons";
import styles from "./ui.module.scss";

const tabs = [
  { href: "/", label: "Главная", Icon: HomeIcon },
  { href: "/history", label: "История", Icon: ClockIcon },
  { href: "/friends", label: "Друзья", Icon: UsersIcon },
  { href: "/help", label: "Помощь", Icon: HelpIcon },
];

export default function TabBar() {
  const pathname = usePathname();

  return (
    <nav className={styles.tabbar} aria-label="Главное меню">
      <div className={styles.tabbarInner}>
        {tabs.map(({ href, label, Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`${styles.tab} ${active ? styles.tabActive : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={24} />
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
