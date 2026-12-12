import styles from "./Home.module.scss";

export default function Home() {
  return (
    <main className="app-screen">
      <div className="screen">

        <header className={styles.header}>
          <div className={styles.greeting}>
            Привет, Айжан
          </div>

          <div className={styles.headerContent}>
            <h1 className={styles.title}>Печать</h1>

            <button className={styles.avatar}>
              АС
            </button>
          </div>
        </header>

        <section className={styles.printerCard}>
          <div className={styles.printerStatus}>
            <span className={styles.statusDot} />

            <div className={styles.printerInfo}>
              <h2 className={styles.printerName}>
                Narhoz · главный корпус
              </h2>

              <p className={styles.printerDescription}>
                Принтер готов · бумага есть · в очереди 2
              </p>
            </div>
          </div>

          <span className={styles.chevron}>›</span>
        </section>

        <section className={styles.limitCard}>
          <div className={styles.limitHeader}>
            <div>
              <p className={styles.limitLabel}>
                Бесплатно сегодня
              </p>

              <div className={styles.limitValue}>
                <span>14</span>
                <small>из 20 листов</small>
              </div>
            </div>

            <button className={styles.limitButton}>
              Лимиты
            </button>
          </div>

          <div className={styles.progressTrack}>
            <div className={styles.progressFill} />
          </div>

          <p className={styles.limitFooter}>
            На неделе осталось 62 из 100 · +20 бонусных
          </p>
        </section>

      </div>
    </main>
  );
}