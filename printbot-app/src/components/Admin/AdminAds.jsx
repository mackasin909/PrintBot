"use client";

import { useEffect, useState } from "react";

import { LoadState, Progress } from "@/components/ui/Bits";
import { useApi } from "@/hooks/useApi";
import { api, apiBlobUrl, apiForm } from "@/lib/api";

import AdminHeader from "./AdminHeader";
import styles from "./Admin.module.scss";

const ARTWORK = ".png,.jpg,.jpeg,.webp,.pdf,image/*,application/pdf";
const statusText = { active: "идёт", paused: "пауза", finished: "выпуски кончились" };
const num = (n) => n.toLocaleString("ru-RU");

export default function AdminAds() {
  const { data, error, loading, reload, setData } = useApi("/admin/ads");
  const [toggling, setToggling] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [adding, setAdding] = useState(false);

  const toggle = async () => {
    setToggling(true);
    setActionError(null);
    try {
      const res = await api("/admin/ads/settings", { method: "PUT", body: { enabled: !data.enabled } });
      setData((d) => ({ ...d, enabled: res.enabled }));
    } catch (e) {
      setActionError(e.message);
    }
    setToggling(false);
  };

  const replace = (ad) => setData((d) => ({ ...d, ads: d.ads.map((a) => (a.id === ad.id ? ad : a)) }));

  return (
    <main className="app-screen" data-theme="dark">
      <div className="screen">
        <AdminHeader title="Реклама" />

        {!data ? (
          <LoadState dark loading={loading} error={error} onRetry={reload} />
        ) : (
          <>
            <section className={styles.card}>
              <div className={styles.toggleRow}>
                <div>
                  <h2 className={styles.cardTitle}>Печатать рекламу на обороте</h2>
                  <p className={styles.note}>
                    Нужен принтер с автоматической двусторонней печатью. Тестовый HP LaserJet P1005 так не умеет —
                    держите выключенным.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={data.enabled}
                  aria-label="Печатать рекламу на обороте"
                  className={styles.switch}
                  onClick={toggle}
                  disabled={toggling}
                />
              </div>
              <p className={styles.note}>
                Реклама чередуется по заданиям: первому человеку — первая, следующему — вторая. Один выпуск = один лист.
                Когда выпуски заканчиваются, реклама сама выходит из очереди.
              </p>
              {actionError && <p className={styles.actionError}>{actionError}</p>}
            </section>

            <ul className="stack stack--md">
              {data.ads.map((ad) => (
                <AdCard key={ad.id} ad={ad} onChange={replace} onDelete={() => reload()} />
              ))}
              {data.ads.length === 0 && <li className={styles.empty}>Рекламы пока нет</li>}
            </ul>

            {adding ? (
              <AdForm
                onCancel={() => setAdding(false)}
                onSaved={() => {
                  setAdding(false);
                  reload();
                }}
              />
            ) : (
              <button type="button" className={styles.primary} onClick={() => setAdding(true)}>
                Добавить рекламу
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function AdPreview({ ad }) {
  const [url, setUrl] = useState(null);

  useEffect(() => {
    if (!ad.hasPreview) return undefined;
    let alive = true;
    let objectUrl = null;
    apiBlobUrl(`/admin/ads/${ad.id}/preview?v=${ad.fileName || ""}`)
      .then((u) => {
        objectUrl = u;
        if (alive) setUrl(u);
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [ad.id, ad.hasPreview, ad.fileName]);

  return (
    <span className={styles.adPreview}>
      {ad.hasPreview && url ? (
        // eslint-disable-next-line @next/next/no-img-element -- превью приходит blob-ссылкой с авторизацией
        <img src={url} alt={`Макет ${ad.name}`} />
      ) : (
        "PDF"
      )}
    </span>
  );
}

function AdCard({ ad, onChange, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const togglePause = () =>
    run(async () => onChange(await api(`/admin/ads/${ad.id}`, { method: "PATCH", body: { active: !ad.active } })));

  const replaceFile = (file) =>
    run(async () => {
      const form = new FormData();
      form.append("file", file);
      onChange(await apiForm(`/admin/ads/${ad.id}/file`, form, { method: "PUT" }));
    });

  const remove = () => {
    const ask = window.Telegram?.WebApp?.showConfirm;
    const go = () => run(async () => {
      await api(`/admin/ads/${ad.id}`, { method: "DELETE" });
      onDelete();
    });
    const text = `Убрать рекламу «${ad.name}»? Она перестанет печататься, макет удалится.`;
    if (ask) ask.call(window.Telegram.WebApp, text, (ok) => ok && go());
    else if (window.confirm(text)) go();
  };

  return (
    <li className={styles.adCard}>
      <div className={styles.adTop}>
        <AdPreview ad={ad} />
        <div className={styles.adInfo}>
          <p className={styles.adName}>
            {ad.name}
            <span className={`${styles.adStatus} ${styles[`adStatus_${ad.status}`]}`}>{statusText[ad.status]}</span>
            {ad.isNext && <span className={styles.nextTag}>следующая</span>}
          </p>
          <p className={styles.adMeta}>
            Напечатано {num(ad.printed)} из {num(ad.quota)} · осталось {num(ad.left)}
          </p>
          {ad.fileName && <p className={styles.adMeta}>{ad.fileName}</p>}
        </div>
      </div>

      <Progress value={ad.printed} max={ad.quota} color="#60A5FA" trackColor="#334155" height={8} />

      {editing ? (
        <AdForm
          ad={ad}
          onCancel={() => setEditing(false)}
          onSaved={(updated) => {
            onChange(updated);
            setEditing(false);
          }}
        />
      ) : (
        <div className={styles.buttons}>
          <button type="button" className={`${styles.ghost} ${styles.small}`} onClick={() => setEditing(true)} disabled={busy}>
            Изменить
          </button>
          <button type="button" className={`${styles.ghost} ${styles.small}`} onClick={togglePause} disabled={busy || ad.status === "finished"}>
            {ad.active ? "Пауза" : "Запустить"}
          </button>
          <label className={`${styles.ghost} ${styles.small} ${styles.ghostLink}`} style={{ justifyContent: "center" }}>
            Макет
            <input
              type="file"
              accept={ARTWORK}
              hidden
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) replaceFile(file);
              }}
            />
          </label>
          <button type="button" className={styles.dangerText} onClick={remove} disabled={busy}>
            Убрать
          </button>
        </div>
      )}
      {error && <p className={styles.actionError}>{error}</p>}
    </li>
  );
}

// Форма добавления (ad не задан) или изменения названия и количества выпусков.
function AdForm({ ad, onCancel, onSaved }) {
  const [name, setName] = useState(ad?.name || "");
  const [quota, setQuota] = useState(ad ? String(ad.quota) : "1000");
  const [file, setFile] = useState(null);
  const [state, setState] = useState(null);

  const minQuota = ad ? ad.printed : 1;
  const valid = name.trim() && quota !== "" && Number(quota) >= minQuota && (ad || file);

  const submit = async (e) => {
    e.preventDefault();
    if (!valid) return;
    setState("saving");
    try {
      if (ad) {
        onSaved(await api(`/admin/ads/${ad.id}`, { method: "PATCH", body: { name: name.trim(), quota: Number(quota) } }));
      } else {
        const form = new FormData();
        form.append("name", name.trim());
        form.append("quota", quota);
        form.append("file", file);
        onSaved(await apiForm("/admin/ads", form));
      }
    } catch (err) {
      setState(err.message);
    }
  };

  return (
    <form className={ad ? styles.limitsEditor : styles.card} onSubmit={submit}>
      {!ad && <h2 className={styles.cardTitle}>Новая реклама</h2>}
      <label className={styles.field}>
        <span className={styles.fieldLabel}>Рекламодатель</span>
        <input className={styles.input} value={name} maxLength={60} placeholder="Например, IPD" onChange={(e) => setName(e.target.value)} />
      </label>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>Сколько листов выпустить</span>
        <input
          className={styles.input}
          inputMode="numeric"
          value={quota}
          onChange={(e) => setQuota(e.target.value.replace(/\D/g, ""))}
        />
        {ad && <span className={styles.note}>Не меньше уже напечатанного: {num(ad.printed)}</span>}
      </label>
      {!ad && (
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Макет: картинка или PDF (первая страница), печатается на A4</span>
          <input className={styles.fileInput} type="file" accept={ARTWORK} onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
      )}
      {state && state !== "saving" && <p className={styles.actionError}>{state}</p>}
      <div className={styles.buttons}>
        <button type="button" className={styles.ghost} onClick={onCancel}>
          Отмена
        </button>
        <button type="submit" className={`${styles.primary} ${styles.small}`} disabled={!valid || state === "saving"}>
          {state === "saving" ? "Сохраняем…" : ad ? "Сохранить" : "Добавить"}
        </button>
      </div>
    </form>
  );
}
