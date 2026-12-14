"use client";

import { useState } from "react";
import Link from "next/link";

import { UserIcon } from "@/components/ui/Icons";
import { useTelegramUser } from "@/hooks/useTelegramUser";

import styles from "./Home.module.scss";

export default function HomeGreeting({ isAdmin = false }) {
  const user = useTelegramUser();
  const [photoFailed, setPhotoFailed] = useState(false);
  const showPhoto = user?.photoUrl && !photoFailed;

  return (
    <header className={styles.header}>
      <div className={styles.headerText}>
        <p className={styles.eyebrow}>Бесплатная печать для студентов</p>
        <h1 className={styles.title}>{user?.firstName ? `Привет, ${user.firstName}` : "Привет!"}</h1>
      </div>
      <div className={styles.headerSide}>
        {isAdmin && (
          <Link href="/admin" className={styles.adminLink} aria-label="Перейти в режим админа">
            Админка
          </Link>
        )}
        <Link href="/register" className={styles.avatar} aria-label="Профиль">
        {showPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element -- аватар с t.me, оптимизация не нужна
          <img src={user.photoUrl} alt="" className={styles.avatarPhoto} onError={() => setPhotoFailed(true)} />
        ) : user?.initials ? (
          user.initials
        ) : (
          <UserIcon size={22} />
        )}
        </Link>
      </div>
    </header>
  );
}
