"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import PageHeader from "@/components/ui/PageHeader";
import { LoadState } from "@/components/ui/Bits";
import { MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { MAX_COPIES, PAID_PRINTING, PRICE_PER_PAGE, QR_PICKUP } from "@/config/features";
import { formatPrice } from "@/data/mock";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { formatRange, parseRange } from "@/lib/pages";
import { haptic, requestPhone } from "@/lib/telegram";

import styles from "./PrintSettings.module.scss";

const allPages = (n) => new Set(Array.from({ length: n }, (_, i) => i + 1));

export default function PrintSettings({ fileId }) {
  const file = useApi(fileId ? `/files/${fileId}` : null);
  const me = useApi("/me", { refreshMs: 10000 }); // чтобы увидеть, что принтер выключили или включили

  if (!fileId) {
    return (
      <Shell>
        <LoadState error={{ message: "Сначала выберите файл на экране загрузки." }} />
      </Shell>
    );
  }
  if (!file.data || !me.data) {
    const error = file.error || me.error;
    return (
      <Shell>
        <LoadState
          loading={!error}
          error={error}
          onRetry={() => {
            file.reload();
            me.reload();
          }}
        />
      </Shell>
    );
  }
  if (file.data.status !== "ready") {
    return (
      <Shell>
        <LoadState error={{ message: "Этот файл уже напечатан или удалён. Загрузите его снова." }} />
      </Shell>
    );
  }
  // key: при смене файла форма начинается заново
  return <Form key={file.data.id} file={file.data} me={me.data} onMeChange={me.reload} />;
}

function Shell({ children, subtitle }) {
  return (
    <main className="app-screen">
      <div className="screen">
        <PageHeader title="Настройки печати" subtitle={subtitle} backHref="/upload" />
        {children}
      </div>
    </main>
  );
}

function Form({ file, me }) {
  const router = useRouter();
  const total = file.pages;
  const [selected, setSelected] = useState(() => allPages(total));
  const [rangeText, setRangeText] = useState(() => formatRange(allPages(total)));
  const [rangeError, setRangeError] = useState(null);
  const [mode, setMode] = useState("free"); // free | paid
  const [duplex, setDuplex] = useState(false);
  const [copies, setCopies] = useState(1);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const isFree = mode === "free";
  const twoSided = PAID_PRINTING && !isFree && duplex;
  const { today, bonus, available } = me.limits;

  const applySelection = (next) => {
    setSelected(next);
    setRangeText(formatRange(next));
    setRangeError(null);
  };

  const togglePage = (n) => {
    const next = new Set(selected);
    if (next.has(n)) next.delete(n);
    else next.add(n);
    applySelection(next);
  };

  const onRangeChange = (text) => {
    setRangeText(text);
    const parsed = parseRange(text, total);
    if (parsed.error) {
      setRangeError(text.trim() ? parsed.error : null);
      if (!text.trim()) setSelected(new Set());
      return;
    }
    setRangeError(null);
    setSelected(parsed.pages);
  };

  const pagesToPrint = selected.size * copies;
  const sheets = twoSided ? Math.ceil(selected.size / 2) * copies : pagesToPrint;
  const fromLimit = Math.min(sheets, today.left);
  const fromBonus = Math.max(0, sheets - today.left);
  const overLimit = isFree && sheets > available;
  const totalPrice = isFree ? 0 : pagesToPrint * PRICE_PER_PAGE;
  const printerOff = !me.point.online;
  const blocked = me.user.isBlocked || me.point.paused || printerOff;
  const disabled = selected.size === 0 || Boolean(rangeError) || overLimit || sending || blocked;

  const submit = async () => {
    if (disabled) return;
    setSending(true);
    setError(null);
    try {
      // Номер нужен один раз — при первой бесплатной печати.
      if (isFree && !me.user.hasPhone) {
        const ok = await requestPhone();
        if (!ok) {
          setError("Без номера телефона бесплатная печать недоступна. Номер защищает лимиты от фейковых аккаунтов.");
          setSending(false);
          return;
        }
      }
      const job = await api("/jobs", {
        method: "POST",
        body: { file_id: file.id, pages: [...selected], copies, mode },
      });
      haptic("success");
      router.replace(`/print?job=${job.id}`);
    } catch (e) {
      haptic("error");
      setError(e.message);
      setSending(false);
    }
  };

  const pageList = Array.from({ length: total }, (_, i) => i + 1);

  return (
    <main className="app-screen">
      <div className="screen">
        <PageHeader title="Настройки печати" subtitle={`${file.name} · ${total} стр.`} backHref="/upload" />

        {/* Страницы */}
        <section className={`card ${styles.card}`}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Страницы</h2>
            <div className={styles.chips}>
              <button type="button" className={styles.chip} onClick={() => applySelection(allPages(total))}>
                Все
              </button>
              <button type="button" className={styles.chip} onClick={() => applySelection(new Set())}>
                Сбросить
              </button>
            </div>
          </div>

          <div className={`scroller-x ${styles.thumbs}`}>
            {pageList.map((n) => {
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

          <label className={styles.rangeField}>
            <span className={styles.rangeLabel}>Или впишите номера</span>
            <input
              className={`${styles.rangeInput} ${rangeError ? styles.rangeInputError : ""}`}
              value={rangeText}
              onChange={(e) => onRangeChange(e.target.value)}
              placeholder="Например: 1-3, 5"
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={Boolean(rangeError)}
            />
          </label>

          <p className={rangeError ? `${styles.note} ${styles.danger}` : styles.note}>
            {rangeError || `Выбрано ${selected.size} из ${total} · нажмите на страницу, чтобы убрать её`}
          </p>
        </section>

        {/* Режим — только когда включена платная печать */}
        {PAID_PRINTING && (
          <>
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
          </>
        )}

        {/* Печать и копии */}
        <section className={`card ${styles.card}`}>
          {PAID_PRINTING && (
            <>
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
            </>
          )}

          <div className={styles.copies}>
            <div>
              <p className={styles.cardTitle}>Копии</p>
              <p className={styles.note}>До {MAX_COPIES} копий · печать с одной стороны</p>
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
                  {overLimit ? `не хватает (доступно ${available})` : `${today.left - fromLimit} из ${today.total}`}
                </dd>
              </div>
            )}
            {isFree && !overLimit && fromBonus > 0 && (
              <div>
                <dt>Из бонусных листов</dt>
                <dd>
                  {fromBonus} из {bonus}
                </dd>
              </div>
            )}
          </dl>
          {PAID_PRINTING && (
            <>
              <div className={styles.divider} />
              <div className={styles.total}>
                <span>Итого</span>
                <strong>{formatPrice(totalPrice)}</strong>
              </div>
            </>
          )}
        </section>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <div className="spacer" />

        <div className="bottom-action">
          <button type="button" className={styles.submit} disabled={disabled} onClick={submit}>
            {sending ? "Отправляем…" : QR_PICKUP ? "Отправить в очередь" : `Напечатать ${sheets ? `· ${sheets} л.` : ""}`}
          </button>
          <p className={styles.submitHint}>
            {me.point.paused
              ? "Точка на паузе — печать временно недоступна"
              : me.user.isBlocked
                ? "Доступ к печати ограничен"
                : printerOff
                  ? `${me.point.statusText || "Нет связи с принтером"}. Файл сохранён, листы не списаны`
                : isFree && !me.user.hasPhone
                  ? "При первой печати Telegram попросит номер телефона — один раз"
                  : QR_PICKUP
                    ? "Печать начнётся, когда вы отсканируете QR на принтере"
                    : "Печать начнётся сразу — подойдите к принтеру"}
          </p>
        </div>
      </div>
    </main>
  );
}
