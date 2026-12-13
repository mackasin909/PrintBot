"use client";

import { useState } from "react";
import Link from "next/link";

import PageHeader from "@/components/ui/PageHeader";
import { MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { formatPrice, limits } from "@/data/mock";

import styles from "./PrintSettings.module.scss";

const TOTAL_PAGES = 12;
const MAX_COPIES = 5;
const PRICE_PER_PAGE = 25;

const allPages = () => new Set(Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1));

export default function PrintSettings() {
  const [selected, setSelected] = useState(allPages);
  const [mode, setMode] = useState("free"); // free | paid
  const [duplex, setDuplex] = useState(false);
  const [copies, setCopies] = useState(1);

  const isFree = mode === "free";
  const twoSided = !isFree && duplex;

  const togglePage = (n) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  };

  const pagesToPrint = selected.size * copies;
  const sheets = twoSided ? Math.ceil(selected.size / 2) * copies : pagesToPrint;
  const limitLeft = Math.max(0, limits.today.left - sheets);
  const total = isFree ? 0 : pagesToPrint * PRICE_PER_PAGE;
  const overLimit = isFree && sheets > limits.today.left;

  return (
    <main className="app-screen">
      <div className="screen">
        <PageHeader title="Настройки печати" subtitle={`Статистика_лекция_5.pdf · ${TOTAL_PAGES} страниц`} backHref="/upload" />

        {/* Страницы */}
        <section className={`card ${styles.card}`}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Страницы</h2>
            <div className={styles.chips}>
              <button type="button" className={styles.chip} onClick={() => setSelected(allPages())}>
                Все
              </button>
              <button type="button" className={styles.chip} onClick={() => setSelected(new Set())}>
                Сбросить
              </button>
            </div>
          </div>

          <div className={`scroller-x ${styles.thumbs}`}>
            {Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1).map((n) => {
              const on = selected.has(n);
              return (
                <button
                  key={n}
                  type="button"
                  className={`${styles.thumb} ${on ? styles.thumbOn : ""}`}
                  onClick={() => togglePage(n)}
                  aria-pressed={on}
                  aria-label={`Страница ${n}`}
                >
                  <span className={styles.thumbPage} aria-hidden="true">
                    <i className={styles.lineShort} />
                    <i />
                    <i />
                    <i className={styles.lineMid} />
                    <i className={styles.block} />
                    <i />
                  </span>
                  <span className={styles.thumbNum}>{n}</span>
                </button>
              );
            })}
          </div>

          <p className={styles.note}>
            Выбрано {selected.size} из {TOTAL_PAGES} · нажмите на страницу, чтобы убрать её
          </p>
        </section>

        {/* Режим */}
        <h2 className={styles.sectionTitle}>Режим</h2>
        <div className="grid grid--2" role="radiogroup" aria-label="Режим печати">
          <button
            type="button"
            role="radio"
            aria-checked={isFree}
            className={`${styles.mode} ${isFree ? styles.modeOn : ""}`}
            onClick={() => setMode("free")}
          >
            <span className={`${styles.modePrice} ${styles.priceFree}`}>0 ₸</span>
            <span className={styles.modeTitle}>Бесплатно</span>
            <span className={styles.modeText}>Реклама на обороте, списывается из лимита</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={!isFree}
            className={`${styles.mode} ${!isFree ? styles.modeOn : ""}`}
            onClick={() => setMode("paid")}
          >
            <span className={`${styles.modePrice} ${styles.pricePaid}`}>{PRICE_PER_PAGE} ₸ / стр.</span>
            <span className={styles.modeTitle}>Платно</span>
            <span className={styles.modeText}>Чистый лист без рекламы, без лимита</span>
          </button>
        </div>

        {/* Печать и копии */}
        <section className={`card ${styles.card}`}>
          <h2 className={styles.cardTitle}>Печать</h2>

          <div className={styles.segmented} role="radiogroup" aria-label="Стороны листа">
            <button
              type="button"
              role="radio"
              aria-checked={!twoSided}
              className={`${styles.segment} ${!twoSided ? styles.segmentOn : ""}`}
              onClick={() => setDuplex(false)}
            >
              Одна сторона
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={twoSided}
              disabled={isFree}
              className={`${styles.segment} ${twoSided ? styles.segmentOn : ""}`}
              onClick={() => setDuplex(true)}
            >
              Две стороны
            </button>
          </div>

          {isFree && (
            <p className={styles.note}>
              В бесплатном режиме оборот занят рекламой, поэтому печать только с одной стороны.
            </p>
          )}

          <div className={styles.divider} />

          <div className={styles.copies}>
            <div>
              <p className={styles.cardTitle}>Копии</p>
              <p className={styles.note}>До {MAX_COPIES} копий</p>
            </div>
            <div className={styles.stepper}>
              <button
                type="button"
                className={styles.stepButton}
                onClick={() => setCopies((c) => Math.max(1, c - 1))}
                disabled={copies <= 1}
                aria-label="Меньше копий"
              >
                <MinusIcon size={18} />
              </button>
              <span className={styles.stepValue} aria-live="polite">
                {copies}
              </span>
              <button
                type="button"
                className={styles.stepButton}
                onClick={() => setCopies((c) => Math.min(MAX_COPIES, c + 1))}
                disabled={copies >= MAX_COPIES}
                aria-label="Больше копий"
              >
                <PlusIcon size={18} />
              </button>
            </div>
          </div>
        </section>

        {/* Итог */}
        <section className={`card ${styles.card} ${styles.summary}`}>
          <dl className={styles.summaryList}>
            <div>
              <dt>Страниц к печати</dt>
              <dd>{pagesToPrint}</dd>
            </div>
            <div>
              <dt>Листов бумаги</dt>
              <dd>{sheets}</dd>
            </div>
            {isFree && (
              <div>
                <dt>Останется в лимите сегодня</dt>
                <dd className={overLimit ? styles.danger : ""}>
                  {overLimit ? "не хватает" : `${limitLeft} из ${limits.today.total}`}
                </dd>
              </div>
            )}
          </dl>
          <div className={styles.divider} />
          <div className={styles.total}>
            <span>Итого</span>
            <strong>{formatPrice(total)}</strong>
          </div>
        </section>

        <div className="spacer" />

        <div className="bottom-action">
          <Link
            href="/print"
            className={styles.submit}
            aria-disabled={selected.size === 0 || overLimit}
            onClick={(e) => (selected.size === 0 || overLimit) && e.preventDefault()}
          >
            Отправить в очередь
          </Link>
          <p className={styles.submitHint}>Печать начнётся, когда вы отсканируете QR на принтере</p>
        </div>
      </div>
    </main>
  );
}
