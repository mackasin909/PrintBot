"""Перевод любого принятого файла в PDF, подсчёт страниц и вырезка выбранных страниц."""

import logging
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageOps
from pypdf import PdfReader, PdfWriter

from . import config

log = logging.getLogger("printbot.convert")


class ConvertError(Exception):
    """Сообщение в args[0] показывается пользователю как есть."""


def check_extension(name: str) -> str:
    ext = Path(name).suffix.lower()
    if ext not in config.ALLOWED_EXT:
        raise ConvertError("Такой формат не поддерживается. Подойдут PDF, Word, PowerPoint, Excel, TXT и картинки.")
    if ext in config.OFFICE_EXT and not config.find_soffice():
        raise ConvertError("Сейчас принимаем только PDF и картинки: на точке не установлен LibreOffice.")
    return ext


def _image_to_pdf(src: Path, dst: Path) -> None:
    frames = []
    with Image.open(src) as img:
        for i in range(getattr(img, "n_frames", 1)):  # многостраничный TIFF
            img.seek(i)
            frame = ImageOps.exif_transpose(img).convert("RGB")
            frames.append(frame)
            if src.suffix.lower() == ".gif":
                break  # у GIF печатаем первый кадр
    frames[0].save(dst, "PDF", resolution=150, save_all=True, append_images=frames[1:])


def _office_to_pdf(src: Path, dst: Path) -> None:
    soffice = config.find_soffice()
    if not soffice:
        raise ConvertError("Не установлен LibreOffice: этот формат пока не принимаем.")
    with tempfile.TemporaryDirectory() as out, tempfile.TemporaryDirectory() as profile:
        # Отдельный профиль, чтобы конвертация не конфликтовала с открытым LibreOffice.
        cmd = [
            soffice,
            f"-env:UserInstallation={Path(profile).as_uri()}",
            "--headless",
            "--convert-to",
            "pdf",
            "--outdir",
            out,
            str(src),
        ]
        try:
            subprocess.run(cmd, capture_output=True, timeout=180, check=True)
        except (subprocess.SubprocessError, OSError) as e:
            log.warning("LibreOffice не смог перевести %s: %s", src.name, e)
            raise ConvertError("Не получилось открыть файл. Сохраните его как PDF и загрузите снова.") from e
        produced = Path(out) / (src.stem + ".pdf")
        if not produced.exists():
            raise ConvertError("Не получилось открыть файл. Сохраните его как PDF и загрузите снова.")
        produced.replace(dst)


def to_pdf(src: Path, ext: str) -> Path:
    """Переводит src в PDF рядом с ним. Исходник удаляется. Возвращает путь к PDF."""
    if ext == ".pdf":
        return src
    dst = src.with_suffix(".pdf")
    try:
        if ext in config.IMAGE_EXT:
            try:
                _image_to_pdf(src, dst)
            except Exception as e:
                raise ConvertError("Не получилось открыть картинку.") from e
        else:
            _office_to_pdf(src, dst)
    finally:
        src.unlink(missing_ok=True)
    return dst


def count_pages(pdf: Path) -> int:
    try:
        reader = PdfReader(str(pdf))
        if reader.is_encrypted:
            reader.decrypt("")
        return len(reader.pages)
    except Exception as e:
        raise ConvertError("Не получилось прочитать PDF: возможно, он повреждён или защищён паролем.") from e


def process_upload(raw: Path, orig_name: str) -> tuple[Path, int]:
    """Полный цикл для загруженного файла: PDF + число страниц. При ошибке всё удаляет."""
    ext = check_extension(orig_name)
    pdf = to_pdf(raw, ext)
    try:
        pages = count_pages(pdf)
        if pages < 1:
            raise ConvertError("В файле нет страниц.")
        if pages > config.MAX_PAGES:
            raise ConvertError(f"В файле {pages} страниц, а можно не больше {config.MAX_PAGES}.")
    except ConvertError:
        pdf.unlink(missing_ok=True)
        raise
    return pdf, pages


# ------------------ страницы ------------------
def parse_pages(spec: list[int], total: int) -> list[int]:
    """Проверяет список страниц (с 1), убирает повторы, сортирует."""
    pages = sorted({int(p) for p in spec})
    if not pages:
        raise ConvertError("Выберите хотя бы одну страницу.")
    if pages[0] < 1 or pages[-1] > total:
        raise ConvertError("В выборе есть страницы, которых нет в файле.")
    return pages


def pages_to_text(pages: list[int]) -> str:
    """[1,2,3,5] -> "1-3,5"."""
    parts, start, prev = [], pages[0], pages[0]
    for p in pages[1:] + [None]:
        if p is not None and p == prev + 1:
            prev = p
            continue
        parts.append(str(start) if start == prev else f"{start}-{prev}")
        if p is not None:
            start = prev = p
    return ",".join(parts)


def extract_pages(src: Path, pages: list[int], copies: int, dst: Path, backs: list[str | None] | None = None) -> None:
    """Собирает PDF только из выбранных страниц, повторённых copies раз (копии подряд).

    backs — оборот каждого листа (PDF рекламы или None — пустой). Если задан, после каждой
    страницы студента идёт страница оборота: PDF печатается в двустороннем режиме.
    """
    reader = PdfReader(str(src))
    if reader.is_encrypted:
        reader.decrypt("")
    writer = PdfWriter()
    back_pages: dict[str, object] = {}
    sheet = 0
    for _ in range(copies):
        for p in pages:
            page = reader.pages[p - 1]
            writer.add_page(page)
            if backs is not None:
                back = backs[sheet] if sheet < len(backs) else None
                if back:
                    if back not in back_pages:
                        back_pages[back] = PdfReader(back).pages[0]
                    writer.add_page(back_pages[back])
                else:
                    box = page.mediabox
                    writer.add_blank_page(width=float(box.width), height=float(box.height))
            sheet += 1
    with open(dst, "wb") as f:
        writer.write(f)
