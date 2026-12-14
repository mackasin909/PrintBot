// Диапазоны страниц: "1-3, 5" <-> Set {1, 2, 3, 5}.

export function formatRange(selected) {
  const pages = [...selected].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < pages.length; i++) {
    const start = pages[i];
    while (pages[i + 1] === pages[i] + 1) i++;
    parts.push(start === pages[i] ? `${start}` : `${start}-${pages[i]}`);
  }
  return parts.join(", ");
}

/** Возвращает { pages: Set } или { error: "текст" }. */
export function parseRange(text, total) {
  const pages = new Set();
  const chunks = text.split(/[,;\s]+/).filter(Boolean);
  if (!chunks.length) return { error: "Впишите страницы, например 1-3, 5" };
  for (const chunk of chunks) {
    const m = chunk.match(/^(\d+)(?:[-–—](\d+))?$/);
    if (!m) return { error: `Не понимаю «${chunk}». Пример: 1-3, 5` };
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b < 1 || a > total || b > total) return { error: `В файле только ${total} стр.` };
    for (let p = Math.min(a, b); p <= Math.max(a, b); p++) pages.add(p);
  }
  return { pages };
}
