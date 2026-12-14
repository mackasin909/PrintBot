"""Реклама на обороте: макеты, лимиты выпусков, чередование между заданиями.

Один выпуск = один лист с рекламой на обороте.
Чередование по заданиям: первому человеку IPD, следующему Impulse и т.д.
Если у рекламы кончились выпуски посреди задания, остальные листы получает следующая.
"""

from pathlib import Path

from PIL import Image, ImageOps
from pypdf import PdfReader, PdfWriter

from . import config, db
from .convert import ConvertError

ADS_DIR = config.DATA_DIR / "ads"
A4_PX = (1240, 1754)  # A4 при 150 dpi
MARGIN = 60


def _image_to_a4(src: Path, pdf: Path, preview: Path) -> None:
    with Image.open(src) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        box = (A4_PX[0] - 2 * MARGIN, A4_PX[1] - 2 * MARGIN)
        fitted = ImageOps.contain(img, box, Image.LANCZOS)
        page = Image.new("RGB", A4_PX, "white")
        page.paste(fitted, ((A4_PX[0] - fitted.width) // 2, (A4_PX[1] - fitted.height) // 2))
        page.save(pdf, "PDF", resolution=150)
        thumb = img.copy()
        thumb.thumbnail((480, 480))
        thumb.save(preview, "JPEG", quality=82)


def _pdf_first_page(src: Path, pdf: Path) -> None:
    reader = PdfReader(str(src))
    if reader.is_encrypted:
        reader.decrypt("")
    if not reader.pages:
        raise ConvertError("В PDF нет страниц.")
    writer = PdfWriter()
    writer.add_page(reader.pages[0])
    with open(pdf, "wb") as f:
        writer.write(f)


def save_artwork(ad_id: int, src: Path, orig_name: str) -> tuple[str, str | None]:
    """Макет (картинка или PDF) -> одна страница A4 для оборота. Возвращает (pdf, превью)."""
    ADS_DIR.mkdir(parents=True, exist_ok=True)
    ext = Path(orig_name).suffix.lower()
    pdf = ADS_DIR / f"ad_{ad_id}.pdf"
    preview = ADS_DIR / f"ad_{ad_id}.jpg"
    try:
        if ext in config.IMAGE_EXT:
            _image_to_a4(src, pdf, preview)
            return str(pdf), str(preview)
        if ext == ".pdf":
            _pdf_first_page(src, pdf)
            preview.unlink(missing_ok=True)
            return str(pdf), None
    except ConvertError:
        raise
    except Exception as e:
        raise ConvertError("Не получилось открыть макет. Подойдут PNG, JPG или PDF.") from e
    raise ConvertError("Макет рекламы — картинка (PNG, JPG) или PDF.")


def delete_files(ad) -> None:
    for p in (ad["pdf_path"], ad["preview"]):
        if p:
            Path(p).unlink(missing_ok=True)


def _available(con) -> list:
    return con.execute(
        "SELECT * FROM ads WHERE active=1 AND archived=0 AND printed<quota AND pdf_path IS NOT NULL ORDER BY id"
    ).fetchall()


def next_ad_id(con) -> int | None:
    """Чья реклама будет у следующего задания (для админки)."""
    ads = _available(con)
    if not ads:
        return None
    cursor = int(db.get_setting(con, "ad_cursor", "0") or 0)
    after = [a for a in ads if a["id"] > cursor]
    return (after or ads)[0]["id"]


def plan(con, sheets: int) -> list[tuple[int, str, int]]:
    """Какая реклама на скольких листах: [(ad_id, pdf_path, листов)]. Ничего не списывает."""
    ads = _available(con)
    if not ads or sheets <= 0:
        return []
    cursor = int(db.get_setting(con, "ad_cursor", "0") or 0)
    start = next((i for i, a in enumerate(ads) if a["id"] > cursor), 0)
    ordered = ads[start:] + ads[:start]
    result, left = [], sheets
    for a in ordered:
        if left == 0:
            break
        n = min(left, a["quota"] - a["printed"])
        if n > 0:
            result.append((a["id"], a["pdf_path"], n))
            left -= n
    return result


def commit(con, job_id: int, used: list[tuple[int, str, int]]) -> None:
    """Задание напечатано: списываем выпуски и сдвигаем очередь на следующего рекламодателя."""
    for ad_id, _, n in used:
        con.execute("UPDATE ads SET printed=printed+? WHERE id=?", (n, ad_id))
        con.execute("INSERT OR REPLACE INTO job_ads (job_id, ad_id, sheets) VALUES (?,?,?)", (job_id, ad_id, n))
    if used:
        db.set_setting(con, "ad_cursor", str(used[0][0]))


def backs_for(used: list[tuple[int, str, int]], sheets: int) -> list[str | None]:
    """Оборот для каждого листа по порядку; None — пустой оборот (реклама кончилась)."""
    backs: list[str | None] = []
    for _, path, n in used:
        backs.extend([path] * n)
    return backs + [None] * (sheets - len(backs))
