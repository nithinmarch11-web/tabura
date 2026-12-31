"""In-memory A4 application PDF generation with ReportLab.

No files or user values are written to disk. The completed PDF is returned as
bytes and streamed directly to the browser.

Kannada needs Unicode shaping. The bundled Hind Mysuru font covers both Latin
and Kannada, and ReportLab uses HarfBuzz when ``uharfbuzz`` is installed.
"""

from __future__ import annotations

import io
import os
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from .ai_extractor import display_value

PROJECT_ROOT = Path(__file__).resolve().parents[2]
FONT_DIR = PROJECT_ROOT / "static" / "fonts"
BUNDLED_FONT_REGULAR = FONT_DIR / "HindMysuru-Regular.ttf"
BUNDLED_FONT_BOLD = FONT_DIR / "HindMysuru-Bold.ttf"

FONT_NAME = "VoiceFormUnicode"
FONT_BOLD_NAME = "VoiceFormUnicode-Bold"

NAVY = colors.HexColor("#16324F")
TEAL = colors.HexColor("#0F5C5C")
TEXT = colors.HexColor("#17212B")
MUTED = colors.HexColor("#52606D")
GRID = colors.HexColor("#B8C4D0")
LABEL_BG = colors.HexColor("#EEF3F7")
SOFT_BG = colors.HexColor("#F8FAFC")
WHITE = colors.white

COPY = {
    "en": {
        "title": "Student Scholarship / Bus Pass Application",
        "subtitle": "VoiceForm assisted application",
        "date": "Application date",
        "field": "Field",
        "details": "Details",
        "note": (
            "This form was completed through a guided voice conversation. "
            "Please verify every entry before signing."
        ),
        "declaration": (
            "I declare that the information given above is true and correct "
            "to the best of my knowledge."
        ),
        "place": "Place: ______________________________",
        "signature": "Signature of Applicant",
        "footer": "Generated with VoiceForm  |  Your data is not stored on this server.",
    },
    "kn": {
        "title": "ವಿದ್ಯಾರ್ಥಿ ವೇತನ / ಬಸ್ ಪಾಸ್ ಅರ್ಜಿ",
        "subtitle": "ವಾಯ್ಸ್‌ಫಾರ್ಮ್ ಸಹಾಯದಿಂದ ಭರ್ತಿ ಮಾಡಿದ ಅರ್ಜಿ",
        "date": "ಅರ್ಜಿಯ ದಿನಾಂಕ",
        "field": "ಕ್ಷೇತ್ರ",
        "details": "ವಿವರ",
        "note": (
            "ಈ ಅರ್ಜಿಯನ್ನು ಧ್ವನಿ ಸಂವಾದದ ಮೂಲಕ ಭರ್ತಿ ಮಾಡಲಾಗಿದೆ. "
            "ಸಹಿ ಮಾಡುವ ಮೊದಲು ಎಲ್ಲಾ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ."
        ),
        "declaration": (
            "ಮೇಲೆ ನೀಡಿರುವ ಮಾಹಿತಿಯು ನನ್ನ ತಿಳಿದಿರುವ ಮಟ್ಟಿಗೆ ಸರಿಯಾಗಿದೆ ಮತ್ತು "
            "ನಿಜವಾಗಿದೆ ಎಂದು ನಾನು ಘೋಷಿಸುತ್ತೇನೆ."
        ),
        "place": "ಸ್ಥಳ: ______________________________",
        "signature": "ಅರ್ಜಿದಾರರ ಸಹಿ",
        "footer": "Generated with VoiceForm  |  Your data is not stored on this server.",
    },
}


@dataclass(frozen=True)
class PdfFontSet:
    base: str
    bold: str
    has_kannada: bool


_FONT_CACHE: PdfFontSet | None = None
_FONT_RESOLVED = False


def _candidates() -> list[tuple[Path, Path | None, bool]]:
    """Return (regular font, bold companion, is_collection) candidates."""
    result: list[tuple[Path, Path | None, bool]] = []

    env_path = os.getenv("VOICEFORM_KANNADA_FONT", "").strip()
    if env_path:
        path = Path(env_path)
        is_collection = path.suffix.lower() == ".ttc"
        bold_path = None
        if not is_collection and "Regular" in path.name:
            possible_bold = path.with_name(path.name.replace("Regular", "Bold"))
            if possible_bold.exists():
                bold_path = possible_bold
        result.append((path, bold_path, is_collection))

    windows_font = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts" / "Nirmala.ttc"
    result.append((windows_font, None, True))
    result.append((BUNDLED_FONT_REGULAR, BUNDLED_FONT_BOLD, False))
    return result


def _try_font(
    name: str, path: Path, *, subfont_index: int = 0, require_latin: bool = True
) -> TTFont | None:
    if not path.exists():
        return None
    try:
        font = TTFont(name, str(path), subfontIndex=subfont_index)
    except Exception:
        return None
    glyphs = font.face.charToGlyph
    if require_latin and not (ord("A") in glyphs and ord("z") in glyphs):
        return None
    try:
        pdfmetrics.registerFont(font)
    except Exception:
        return None
    return font


def _load_fonts() -> PdfFontSet:
    global _FONT_CACHE, _FONT_RESOLVED
    if _FONT_RESOLVED:
        return _FONT_CACHE or PdfFontSet("Helvetica", "Helvetica-Bold", False)

    for regular_path, bold_path, is_collection in _candidates():
        normal = _try_font(FONT_NAME, regular_path, subfont_index=0)
        if normal is None:
            continue

        bold_name = FONT_NAME
        if is_collection:
            if _try_font(
                FONT_BOLD_NAME,
                regular_path,
                subfont_index=1,
                require_latin=False,
            ):
                bold_name = FONT_BOLD_NAME
        elif bold_path is not None:
            if _try_font(FONT_BOLD_NAME, bold_path, require_latin=False):
                bold_name = FONT_BOLD_NAME

        pdfmetrics.registerFontFamily(
            FONT_NAME,
            normal=FONT_NAME,
            bold=bold_name,
            italic=FONT_NAME,
            boldItalic=bold_name,
        )
        _FONT_CACHE = PdfFontSet(FONT_NAME, bold_name, True)
        _FONT_RESOLVED = True
        return _FONT_CACHE

    _FONT_CACHE = PdfFontSet("Helvetica", "Helvetica-Bold", False)
    _FONT_RESOLVED = True
    return _FONT_CACHE


def _rich_text(text: str) -> str:
    text = "" if text is None else str(text)
    return escape(text).replace("\r\n", "\n").replace("\n", "<br/>")


def _page_footer(canvas: Any, doc: Any) -> None:
    canvas.saveState()
    width, _height = A4
    left = 18 * mm
    right = width - 18 * mm
    y = 9 * mm
    canvas.setStrokeColor(GRID)
    canvas.setLineWidth(0.4)
    canvas.line(left, y + 9, right, y + 9)
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(left, y, COPY["en"]["footer"])
    canvas.drawRightString(right, y, f"Page {doc.page}")
    canvas.restoreState()


def generate_application_pdf(
    values: dict[str, str],
    fields: list[dict[str, Any]],
    language: str = "en",
) -> bytes:
    """Build a printable A4 application PDF and return it as bytes."""
    language = "kn" if language == "kn" else "en"
    fonts = _load_fonts()
    if language == "kn" and not fonts.has_kannada:
        language = "en"
    copy = COPY[language]

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=18 * mm,
        title="VoiceForm - Student Scholarship / Bus Pass Application",
        author="VoiceForm",
        subject="Completed application form",
    )
    content_width = doc.width

    title_style = ParagraphStyle(
        "VFTitle",
        fontName=fonts.bold,
        fontSize=15.5,
        leading=21,
        textColor=NAVY,
        spaceAfter=2,
        shaping=1,
    )
    subtitle_style = ParagraphStyle(
        "VFSubtitle",
        fontName=fonts.base,
        fontSize=9.5,
        leading=13,
        textColor=MUTED,
        shaping=1,
    )
    meta_style = ParagraphStyle(
        "VFMeta",
        fontName=fonts.base,
        fontSize=9.5,
        leading=13,
        textColor=TEXT,
        alignment=TA_RIGHT,
        shaping=1,
    )
    header_style = ParagraphStyle(
        "VFTableHead",
        fontName=fonts.bold,
        fontSize=9.5,
        leading=12,
        textColor=WHITE,
        shaping=1,
    )
    label_style = ParagraphStyle(
        "VFLabel",
        fontName=fonts.bold,
        fontSize=10,
        leading=13.5,
        textColor=NAVY,
        shaping=1,
    )
    value_style = ParagraphStyle(
        "VFValue",
        fontName=fonts.base,
        fontSize=10.5,
        leading=14.5,
        textColor=TEXT,
        shaping=1,
    )
    declaration_style = ParagraphStyle(
        "VFDeclaration",
        fontName=fonts.base,
        fontSize=9.5,
        leading=14,
        textColor=TEXT,
        shaping=1,
    )
    small_style = ParagraphStyle(
        "VFSmall",
        fontName=fonts.base,
        fontSize=9,
        leading=12,
        textColor=TEXT,
        shaping=1,
    )
    right_small_style = ParagraphStyle(
        "VFSmallRight",
        parent=small_style,
        alignment=TA_RIGHT,
    )
    note_style = ParagraphStyle(
        "VFNote",
        parent=small_style,
        textColor=MUTED,
        fontSize=8.5,
        leading=12,
    )

    story: list[Any] = []

    story.append(Paragraph(_rich_text(copy["title"]), title_style))
    story.append(Paragraph(_rich_text(copy["subtitle"]), subtitle_style))
    story.append(Spacer(1, 6))
    today = date.today().strftime("%d/%m/%Y")
    story.append(
        Paragraph(_rich_text(f"{copy['date']}: {today}"), meta_style)
    )
    story.append(Spacer(1, 5))
    story.append(HRFlowable(width="100%", thickness=1.2, color=TEAL, spaceAfter=10))

    table_data: list[list[Any]] = [
        [
            Paragraph(_rich_text(copy["field"]), header_style),
            Paragraph(_rich_text(copy["details"]), header_style),
        ]
    ]

    for field in fields:
        raw_value = str(values.get(field["id"], "") or "").strip()
        shown = display_value(field, raw_value, language) if raw_value else "—"
        label = field["label_kn"] if language == "kn" else field["label_en"]
        table_data.append(
            [
                Paragraph(_rich_text(label), label_style),
                Paragraph(_rich_text(shown), value_style),
            ]
        )

    field_table = Table(
        table_data,
        colWidths=[content_width * 0.36, content_width * 0.64],
        repeatRows=1,
        hAlign="LEFT",
    )
    field_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("GRID", (0, 0), (-1, -1), 0.5, GRID),
                ("BOX", (0, 0), (-1, -1), 0.9, NAVY),
                ("LINEBELOW", (0, 0), (-1, 0), 0.8, NAVY),
                ("BACKGROUND", (0, 1), (0, -1), LABEL_BG),
                ("ROWBACKGROUNDS", (1, 1), (1, -1), [WHITE, SOFT_BG]),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, 0), 7),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 7),
                ("TOPPADDING", (0, 1), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 1), (-1, -1), 7),
            ]
        )
    )
    story.append(field_table)
    story.append(Spacer(1, 8))
    story.append(Paragraph(_rich_text(copy["note"]), note_style))

    signature_table = Table(
        [
            [
                Paragraph(_rich_text(copy["place"]), small_style),
                "",
            ],
            [
                "",
                Paragraph(_rich_text(copy["signature"]), right_small_style),
            ],
        ],
        colWidths=[content_width * 0.5, content_width * 0.5],
        hAlign="LEFT",
    )
    signature_table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (0, 0), "BOTTOM"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (1, 0), (1, 0), 30),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
                ("LINEBELOW", (1, 0), (1, 0), 0.8, TEXT),
                ("ALIGN", (1, 1), (1, 1), "RIGHT"),
            ]
        )
    )

    story.append(
        KeepTogether(
            [
                Spacer(1, 14),
                Paragraph(_rich_text(copy["declaration"]), declaration_style),
                Spacer(1, 16),
                signature_table,
            ]
        )
    )

    doc.build(story, onFirstPage=_page_footer, onLaterPages=_page_footer)
    return buffer.getvalue()
