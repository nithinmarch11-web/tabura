"""Speech transcript extraction for VoiceForm.

The default path is deliberately offline and deterministic: browser speech is
transcribed in the browser, then this module turns the transcript into a clean
form value with regular expressions and bilingual number/date rules.

If GEMINI_API_KEY is configured, Gemini is tried first as an optional smart
extractor. Any API failure or unusable model response quietly falls back to the
rule-based path. Transcripts and extracted values are never logged or stored.
"""

from __future__ import annotations

import json
import logging
import re
import unicodedata
from datetime import date
from typing import Any, Protocol

import httpx

LOGGER = logging.getLogger(__name__)

LANGUAGES = {"en", "kn"}

NOT_UNDERSTOOD = {
    "en": "I could not understand that answer. Please try again or type it.",
    "kn": "ಆ ಉತ್ತರ ನನಗೆ ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.",
}

# ---------------------------------------------------------------------------
# Language data
# ---------------------------------------------------------------------------

_MONTHS = {
    "january": 1,
    "jan": 1,
    "february": 2,
    "feb": 2,
    "march": 3,
    "mar": 3,
    "april": 4,
    "apr": 4,
    "may": 5,
    "june": 6,
    "jun": 6,
    "july": 7,
    "jul": 7,
    "august": 8,
    "aug": 8,
    "september": 9,
    "sept": 9,
    "sep": 9,
    "october": 10,
    "oct": 10,
    "november": 11,
    "nov": 11,
    "december": 12,
    "dec": 12,
    "ಜನವರಿ": 1,
    "ಫೆಬ್ರವರಿ": 2,
    "ಫೆಬ್ರುವರಿ": 2,
    "ಮಾರ್ಚ್": 3,
    "ಏಪ್ರಿಲ್": 4,
    "ಮೇ": 5,
    "ಜೂನ್": 6,
    "ಜುಲೈ": 7,
    "ಆಗಸ್ಟ್": 8,
    "ಸೆಪ್ಟೆಂಬರ್": 9,
    "ಅಕ್ಟೋಬರ್": 10,
    "ನವೆಂಬರ್": 11,
    "ಡಿಸೆಂಬರ್": 12,
}

_MONTH_NAMES_KN = {
    1: "ಜನವರಿ",
    2: "ಫೆಬ್ರವರಿ",
    3: "ಮಾರ್ಚ್",
    4: "ಏಪ್ರಿಲ್",
    5: "ಮೇ",
    6: "ಜೂನ್",
    7: "ಜುಲೈ",
    8: "ಆಗಸ್ಟ್",
    9: "ಸೆಪ್ಟೆಂಬರ್",
    10: "ಅಕ್ಟೋಬರ್",
    11: "ನವೆಂಬರ್",
    12: "ಡಿಸೆಂಬರ್",
}

_MONTH_NAMES_EN = {
    1: "January",
    2: "February",
    3: "March",
    4: "April",
    5: "May",
    6: "June",
    7: "July",
    8: "August",
    9: "September",
    10: "October",
    11: "November",
    12: "December",
}

_MONTH_RE = re.compile(
    r"(?<![\w])(" + "|".join(
        re.escape(name) for name in sorted(_MONTHS, key=len, reverse=True)
    ) + r")(?![\w])",
    re.IGNORECASE,
)

_EN_UNITS = {
    "zero": 0,
    "oh": 0,
    "o": 0,
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
    "thirteen": 13,
    "fourteen": 14,
    "fifteen": 15,
    "sixteen": 16,
    "seventeen": 17,
    "eighteen": 18,
    "nineteen": 19,
}

_EN_TENS = {
    "twenty": 20,
    "thirty": 30,
    "forty": 40,
    "fifty": 50,
    "sixty": 60,
    "seventy": 70,
    "eighty": 80,
    "ninety": 90,
}

_EN_SCALES = {
    "hundred": 100,
    "thousand": 1000,
    "lakh": 100000,
    "lakhs": 100000,
    "lac": 100000,
    "lacs": 100000,
    "million": 1000000,
    "crore": 10000000,
    "crores": 10000000,
    "billion": 1000000000,
}

_KN_DIGITS = {
    "ಸೊನ್ನೆ": 0,
    "ಶೂನ್ಯ": 0,
    "ಒಂದು": 1,
    "ಎರಡು": 2,
    "ಮೂರು": 3,
    "ನಾಲ್ಕು": 4,
    "ಐದು": 5,
    "ಆರು": 6,
    "ಏಳು": 7,
    "ಎಂಟು": 8,
    "ಒಂಬತ್ತು": 9,
}

_KN_TEENS = {
    "ಹತ್ತು": 10,
    "ಹನ್ನೊಂದು": 11,
    "ಹನ್ನೆರಡು": 12,
    "ಹದಿಮೂರು": 13,
    "ಹದಿನಾಲ್ಕು": 14,
    "ಹದಿನೈದು": 15,
    "ಹದಿನಾರು": 16,
    "ಹದಿನೇಳು": 17,
    "ಹದಿನೆಂಟು": 18,
    "ಹತ್ತೊಂಬತ್ತು": 19,
}

_KN_TENS = {
    "ಇಪ್ಪತ್ತು": 20,
    "ಮೂವತ್ತು": 30,
    "ನಲವತ್ತು": 40,
    "ಐವತ್ತು": 50,
    "ಅರವತ್ತು": 60,
    "ಎಪ್ಪತ್ತು": 70,
    "ಎಂಬತ್ತು": 80,
    "ತೊಂಬತ್ತು": 90,
}

# Common Kannada compound numbers. These are especially useful for dates.
_KN_COMPOUNDS = {
    "ಇಪ್ಪತ್ತೊಂದು": 21,
    "ಇಪ್ಪತ್ತೆರಡು": 22,
    "ಇಪ್ಪತ್ತಮೂರು": 23,
    "ಇಪ್ಪತ್ತನಾಲ್ಕು": 24,
    "ಇಪ್ಪತ್ತೈದು": 25,
    "ಇಪ್ಪತ್ತಾರು": 26,
    "ಇಪ್ಪತ್ತೇಳು": 27,
    "ಇಪ್ಪತ್ತೆಂಟು": 28,
    "ಇಪ್ಪತ್ತೊಂಬತ್ತು": 29,
    "ಮೂವತ್ತೊಂದು": 31,
    "ಮೂವತ್ತೆರಡು": 32,
    "ಮೂವತ್ತಮೂರು": 33,
    "ಮೂವತ್ತನಾಲ್ಕು": 34,
    "ಮೂವತ್ತೈದು": 35,
    "ಮೂವತ್ತಾರು": 36,
    "ಮೂವತ್ತೇಳು": 37,
    "ಮೂವತ್ತೆಂಟು": 38,
    "ಮೂವತ್ತೊಂಬತ್ತು": 39,
    "ನಲವತ್ತೊಂದು": 41,
    "ನಲವತ್ತೆರಡು": 42,
    "ನಲವತ್ತಮೂರು": 43,
    "ನಲವತ್ತನಾಲ್ಕು": 44,
    "ನಲವತ್ತೈದು": 45,
    "ನಲವತ್ತಾರು": 46,
    "ನಲವತ್ತೇಳು": 47,
    "ನಲವತ್ತೆಂಟು": 48,
    "ನಲವತ್ತೊಂಬತ್ತು": 49,
    "ಐವತ್ತೊಂದು": 51,
    "ಐವತ್ತೆರಡು": 52,
    "ಐವತ್ತಮೂರು": 53,
    "ಐವತ್ತನಾಲ್ಕು": 54,
    "ಐವತ್ತೈದು": 55,
    "ಐವತ್ತಾರು": 56,
    "ಐವತ್ತೇಳು": 57,
    "ಐವತ್ತೆಂಟು": 58,
    "ಐವತ್ತೊಂಬತ್ತು": 59,
    "ಅರವತ್ತೊಂದು": 61,
    "ಅರವತ್ತೆರಡು": 62,
    "ಅರವತ್ತಮೂರು": 63,
    "ಅರವತ್ತನಾಲ್ಕು": 64,
    "ಅರವತ್ತೈದು": 65,
    "ಅರವತ್ತಾರು": 66,
    "ಅರವತ್ತೇಳು": 67,
    "ಅರವತ್ತೆಂಟು": 68,
    "ಅರವತ್ತೊಂಬತ್ತು": 69,
    "ಎಪ್ಪತ್ತೊಂದು": 71,
    "ಎಪ್ಪತ್ತೆರಡು": 72,
    "ಎಪ್ಪತ್ತಮೂರು": 73,
    "ಎಪ್ಪತ್ತನಾಲ್ಕು": 74,
    "ಎಪ್ಪತ್ತೈದು": 75,
    "ಎಪ್ಪತ್ತಾರು": 76,
    "ಎಪ್ಪತ್ತೇಳು": 77,
    "ಎಪ್ಪತ್ತೆಂಟು": 78,
    "ಎಪ್ಪತ್ತೊಂಬತ್ತು": 79,
    "ಎಂಬತ್ತೊಂದು": 81,
    "ಎಂಬತ್ತೆರಡು": 82,
    "ಎಂಬತ್ತಮೂರು": 83,
    "ಎಂಬತ್ತನಾಲ್ಕು": 84,
    "ಎಂಬತ್ತೈದು": 85,
    "ಎಂಬತ್ತಾರು": 86,
    "ಎಂಬತ್ತೇಳು": 87,
    "ಎಂಬತ್ತೆಂಟು": 88,
    "ಎಂಬತ್ತೊಂಬತ್ತು": 89,
    "ತೊಂಬತ್ತೊಂದು": 91,
    "ತೊಂಬತ್ತೆರಡು": 92,
    "ತೊಂಬತ್ತಮೂರು": 93,
    "ತೊಂಬತ್ತನಾಲ್ಕು": 94,
    "ತೊಂಬತ್ತೈದು": 95,
    "ತೊಂಬತ್ತಾರು": 96,
    "ತೊಂಬತ್ತೇಳು": 97,
    "ತೊಂಬತ್ತೆಂಟು": 98,
    "ತೊಂಬತ್ತೊಂಬತ್ತು": 99,
}

_KN_SCALES = {
    "ನೂರು": 100,
    "ನೂರ": 100,
    "ಸಾವಿರ": 1000,
    "ಸಾವಿರದ": 1000,
    "ಸಾವಿರವು": 1000,
    "ಲಕ್ಷ": 100000,
    "ಲಕ್ಷದ": 100000,
    "ಲಕ್ಷವು": 100000,
    "ಕೋಟಿ": 10000000,
    "ಕೋಟಿಯ": 10000000,
}

_NUMBER_WORDS = {
    **_EN_UNITS,
    **_EN_TENS,
    **_EN_SCALES,
    **_KN_DIGITS,
    **_KN_TEENS,
    **_KN_TENS,
    **_KN_COMPOUNDS,
    **_KN_SCALES,
}

_DIGIT_WORDS = {
    "zero": "0",
    "oh": "0",
    "o": "0",
    "one": "1",
    "two": "2",
    "three": "3",
    "four": "4",
    "five": "5",
    "six": "6",
    "seven": "7",
    "eight": "8",
    "nine": "9",
    **{word: str(value) for word, value in _KN_DIGITS.items()},
}

# English day ordinals, including hyphenated and two-word forms.
_EN_ORDINALS: dict[str, int] = {
    "first": 1,
    "second": 2,
    "third": 3,
    "fourth": 4,
    "fifth": 5,
    "sixth": 6,
    "seventh": 7,
    "eighth": 8,
    "ninth": 9,
    "tenth": 10,
    "eleventh": 11,
    "twelfth": 12,
    "thirteenth": 13,
    "fourteenth": 14,
    "fifteenth": 15,
    "sixteenth": 16,
    "seventeenth": 17,
    "eighteenth": 18,
    "nineteenth": 19,
    "twentieth": 20,
    "thirtieth": 30,
}
_UNIT_ORDINALS = {
    "first": 1,
    "second": 2,
    "third": 3,
    "fourth": 4,
    "fifth": 5,
    "sixth": 6,
    "seventh": 7,
    "eighth": 8,
    "ninth": 9,
}
for _tens_word, _tens_value in _EN_TENS.items():
    for _unit_word, _unit_value in _UNIT_ORDINALS.items():
        _EN_ORDINALS[f"{_tens_word} {_unit_word}"] = _tens_value + _unit_value
        _EN_ORDINALS[f"{_tens_word}-{_unit_word}"] = _tens_value + _unit_value

_KN_ORDINALS = {
    "ಮೊದಲನೇ": 1,
    "ಎರಡನೇ": 2,
    "ಮೂರನೇ": 3,
    "ನಾಲ್ಕನೇ": 4,
    "ಐದನೇ": 5,
    "ಆರನೇ": 6,
    "ಏಳನೇ": 7,
    "ಎಂಟನೇ": 8,
    "ಒಂಬತ್ತನೇ": 9,
    "ಹತ್ತನೇ": 10,
    "ಹನ್ನೊಂದನೇ": 11,
    "ಹನ್ನೆರಡನೇ": 12,
    "ಹದಿಮೂರನೇ": 13,
    "ಹದಿನಾಲ್ಕನೇ": 14,
    "ಹದಿನೈದನೇ": 15,
    "ಹದಿನಾರನೇ": 16,
    "ಹದಿನೇಳನೇ": 17,
    "ಹದಿನೆಂಟನೇ": 18,
    "ಹತ್ತೊಂಬತ್ತನೇ": 19,
    "ಇಪ್ಪತ್ತನೇ": 20,
    "ಇಪ್ಪತ್ತೊಂದನೇ": 21,
    "ಇಪ್ಪತ್ತೆರಡನೇ": 22,
    "ಇಪ್ಪತ್ತಮೂರನೇ": 23,
    "ಇಪ್ಪತ್ತನಾಲ್ಕನೇ": 24,
    "ಇಪ್ಪತ್ತೈದನೇ": 25,
    "ಇಪ್ಪತ್ತಾರನೇ": 26,
    "ಇಪ್ಪತ್ತೇಳನೇ": 27,
    "ಇಪ್ಪತ್ತೆಂಟನೇ": 28,
    "ಇಪ್ಪತ್ತೊಂಬತ್ತನೇ": 29,
    "ಮೂವತ್ತನೇ": 30,
    "ಮೂವತ್ತೊಂದನೇ": 31,
}

_ORDINALS = {**_EN_ORDINALS, **_KN_ORDINALS}
_ORDINAL_RE = re.compile(
    r"(?<![\w])(" + "|".join(
        re.escape(word) for word in sorted(_ORDINALS, key=len, reverse=True)
    ) + r")(?![\w])",
    re.IGNORECASE,
)

_CONNECTORS = {"and", "ಮತ್ತು"}

_TEXT_FILLERS = {
    "full_name": [
        r"^(?:my\s+(?:full\s+)?name\s+is|my\s+name's|name\s+is|i\s+am|i'm|this\s+is|it\s+is|it's)\s*",
        r"^(?:ನನ್ನ\s+(?:ಪೂರ್ಣ\s+)?ಹೆಸರು(?:\s+ಏನು)?(?:\s+ಎಂದರೆ)?|ನನ್ನ\s+ಹೆಸರು|ಹೆಸರು|ನಾನು)\s*[:,\-]?\s*",
    ],
    "guardian_name": [
        r"^(?:my\s+(?:parent|guardian|father|mother|dad|mom)(?:'s)?\s+(?:full\s+)?name\s+is|my\s+(?:parent|guardian|father|mother|dad|mom)\s+is|(?:parent|guardian|father|mother)(?:'s)?\s+name\s+is)\s*",
        r"^(?:ನನ್ನ\s+(?:(?:ಪೋಷಕರು|ರಕ್ಷಕರು|ಪೋಷಕರ|ರಕ್ಷಕರ|ಅಪ್ಪ|ಅಪ್ಪನ|ಅಮ್ಮ|ಅಮ್ಮನ|ತಂದೆ|ತಂದೆಯ|ತಾಯಿ|ತಾಯಿಯ)(?:ರ)?\s+(?:ಪೂರ್ಣ\s+)?ಹೆಸರು(?:\s+ಏನು)?(?:\s+ಎಂದರೆ)?|(?:ಪೋಷಕರು|ರಕ್ಷಕರು|ಪೋಷಕರ|ರಕ್ಷಕರ|ಅಪ್ಪ|ಅಪ್ಪನ|ಅಮ್ಮ|ಅಮ್ಮನ|ತಂದೆ|ತಂದೆಯ|ತಾಯಿ|ತಾಯಿಯ|ತಂದೆ|ತಾಯಿ))|(?:ಪೋಷಕರು|ರಕ್ಷಕರು|ಪೋಷಕರ|ರಕ್ಷಕರ|ಅಪ್ಪ|ಅಪ್ಪನ|ಅಮ್ಮ|ಅಮ್ಮನ|ತಂದೆ|ತಂದೆಯ|ತಾಯಿ|ತಾಯಿಯ|ತಂದೆ|ತಾಯಿ)(?:ರ|ಯ)?\s+ಹೆಸರು(?:\s+ಏನು)?)\s*[:,\-]?\s*",
    ],
    "institution_name": [
        r"^(?:i\s+(?:study|am\s+studying|am\s+a\s+student)\s+(?:at|in)|i\s+go\s+to|my\s+(?:college|institution|school)(?:'s)?\s+name\s+is|my\s+(?:college|institution|school)\s+is|(?:college|institution|school)\s+name\s+is|the\s+college\s+is)\s*",
        r"^(?:ನನ್ನ\s+(?:ಕಾಲೇಜು|ಕಾಲೇಜಿನ|ಕಾಲೇಜ್|ಸಂಸ್ಥೆ|ಸಂಸ್ಥೆಯ|ಶಾಲೆ|ಶಾಲೆಯ)\s+(?:ಪೂರ್ಣ\s+)?ಹೆಸರು(?:\s+ಏನು)?|ನನ್ನ\s+(?:ಕಾಲೇಜು|ಕಾಲೇಜ್|ಸಂಸ್ಥೆ|ಶಾಲೆ)|(?:ಕಾಲೇಜು|ಕಾಲೇಜಿನ|ಕಾಲೇಜ್|ಸಂಸ್ಥೆ|ಸಂಸ್ಥೆಯ|ಶಾಲೆ|ಶಾಲೆಯ)\s+ಹೆಸರು(?:\s+ಏನು)?|ನಾನು)\s*[:,\-]?\s*",
    ],
    "course_year": [
        r"^(?:i\s+(?:am\s+)?(?:studying|doing|in)|i\s+study|my\s+course\s+is|course\s+is|i\s+am\s+a\s+student\s+of)\s*",
        r"^(?:ನನ್ನ\s+(?:ಕೋರ್ಸ್|ಕೋರ್ಸಿನ)(?:\s+ಹೆಸರು)?(?:\s+ಏನು)?|ನನ್ನ\s+ಕೋರ್ಸ್|ನಾನು)\s*[:,\-]?\s*",
    ],
    "residential_address": [
        r"^(?:my\s+(?:residential\s+)?address\s+is|i\s+(?:live|stay|reside)\s+(?:at|in)|address\s+is)\s*",
        r"^(?:ನನ್ನ\s+(?:ವಾಸಸ್ಥಳದ\s+)?ವಿಳಾಸ(?:\s+ಏನು)?|ನಾನು)\s*[:,\-]?\s*",
    ],
}

_POLITE_START_RE = re.compile(r"^(?:please|kindly|ದಯವಿಟ್ಟು)\s+", re.IGNORECASE)
_POLITE_END_RE = re.compile(
    r"[\s,.;!?]*(?:please|thank\s+you|thanks|ಧನ್ಯವಾದಗಳು|ಧನ್ಯವಾದ|ದಯವಿಟ್ಟು)[.!?]*$",
    re.IGNORECASE,
)
_TRAILING_FILLER_RE = re.compile(
    r"[\s,.;!?]*(?:ಎಂದು\s+ಹೇಳುತ್ತೇನೆ|ಎಂದು\s+ಹೇಳಬಹುದು|ಎಂದು|ಓದುತ್ತಿದ್ದೇನೆ|"
    r"ವಾಸಿಸುತ್ತೇನೆ|ವಾಸ\s+ಮಾಡುತ್ತೇನೆ|that's\s+all)[.!?]*$",
    re.IGNORECASE,
)


# ---------------------------------------------------------------------------
# Small text helpers
# ---------------------------------------------------------------------------


def _clean_transcript(text: str) -> str:
    text = unicodedata.normalize("NFKC", text or "")
    text = text.replace("\x00", "").replace("\ufeff", "").replace("\u200b", "")
    text = re.sub(r"\s+", " ", text).strip()
    return text.strip(" \"'“”‘’")


def _strip_polite(text: str) -> str:
    text = _POLITE_START_RE.sub("", text)
    text = _POLITE_END_RE.sub("", text)
    return text.strip(" \t\r\n\"'“”‘’")


def _strip_leading_fillers(field_id: str, text: str) -> str:
    for pattern in _TEXT_FILLERS.get(field_id, []):
        updated = re.sub(pattern, "", text, count=1, flags=re.IGNORECASE).strip()
        if updated != text:
            text = updated
    return text


def _title_case_latin(text: str) -> str:
    def repl(match: re.Match[str]) -> str:
        word = match.group(0)
        return word[0].upper() + word[1:].lower()

    return re.sub(r"[A-Za-z]+(?:['’\-][A-Za-z]+)*", repl, text)


def _normalize_spaces(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _clean_text_answer(field: dict[str, Any], text: str) -> str | None:
    field_id = field["id"]
    cleaned = _strip_leading_fillers(field_id, _strip_polite(_clean_transcript(text)))
    cleaned = _TRAILING_FILLER_RE.sub("", cleaned).strip(" ,;:-.!?")
    cleaned = _normalize_spaces(cleaned)
    if not cleaned:
        return None
    if field_id in {"full_name", "guardian_name"}:
        cleaned = _title_case_latin(cleaned)
    return cleaned


# ---------------------------------------------------------------------------
# Numbers, digits, dates
# ---------------------------------------------------------------------------


def _normalize_number_word(token: str) -> int | None:
    token = token.casefold().strip(".,!?;:()[]")
    if token in _NUMBER_WORDS:
        return _NUMBER_WORDS[token]
    # Kannada case/ordinal suffixes: "ಸಾವಿರದ", "ಐದನೇ" etc.
    for suffix in ("ನೇ", "ದ", "ವು"):
        if token.endswith(suffix):
            base = token[: -len(suffix)]
            if base in _NUMBER_WORDS:
                return _NUMBER_WORDS[base]
    return None


def _parse_number_tokens(tokens: list[str]) -> int | None:
    total = 0
    current = 0
    saw_number = False

    for raw_token in tokens:
        token = raw_token.casefold().strip(".,!?;:()[]")
        if token in _CONNECTORS:
            continue

        if token.isdigit():
            current += int(token)
            saw_number = True
            continue

        value = _normalize_number_word(token)
        if value is None:
            continue
        saw_number = True

        if value == 100:
            current = (current or 1) * 100
        elif value in {1000, 100000, 1000000, 10000000, 1000000000}:
            total += (current or 1) * value
            current = 0
        else:
            current += value

    if not saw_number:
        return None
    return total + current


def _extract_digit_sequence(text: str) -> str:
    """Read Arabic digits or spoken digit words in the order they were said."""
    text = _clean_transcript(text)
    parts = re.findall(r"\d+|[\w\u0C80-\u0CFF]+", text, flags=re.UNICODE)
    digits: list[str] = []
    i = 0
    while i < len(parts):
        raw = parts[i]
        token = raw.casefold().strip(".,!?;:()[]")
        if token.isdigit():
            digits.append(token)
            i += 1
            continue
        if token in {"double", "ಡಬಲ್"} and i + 1 < len(parts):
            next_token = parts[i + 1].casefold().strip(".,!?;:()[]")
            next_digit = _DIGIT_WORDS.get(next_token)
            if next_digit:
                digits.append(next_digit * 2)
                i += 2
                continue
        if token in {"triple", "ಟ್ರಿಪಲ್"} and i + 1 < len(parts):
            next_token = parts[i + 1].casefold().strip(".,!?;:()[]")
            next_digit = _DIGIT_WORDS.get(next_token)
            if next_digit:
                digits.append(next_digit * 3)
                i += 2
                continue
        digit = _DIGIT_WORDS.get(token)
        if digit is not None:
            digits.append(digit)
        i += 1
    return "".join(digits)


_AMOUNT_SCALES = {
    "thousand": 1_000,
    "thousands": 1_000,
    "lakh": 100_000,
    "lakhs": 100_000,
    "lac": 100_000,
    "lacs": 100_000,
    "million": 1_000_000,
    "millions": 1_000_000,
    "crore": 10_000_000,
    "crores": 10_000_000,
    "billion": 1_000_000_000,
    "billions": 1_000_000_000,
    "ಸಾವಿರ": 1_000,
    "ಲಕ್ಷ": 100_000,
    "ಕೋಟಿ": 10_000_000,
}


def _replace_decimal_scale(match: re.Match[str]) -> str:
    whole, fraction, word = match.group(1), match.group(2), match.group(3)
    word = re.sub(r"(?:ದ|ಯ)$", "", word)
    scale = _AMOUNT_SCALES.get(word)
    if scale is None:
        return match.group(0)
    amount = int(whole) * scale + round(int(fraction) / (10 ** len(fraction)) * scale)
    return str(amount)


def _parse_amount(text: str) -> str | None:
    cleaned = _clean_transcript(text).casefold()
    cleaned = re.sub(
        r"^(?:my\s+(?:family|annual|yearly|household)(?:\s+total)?\s+income(?:\s+is)?|"
        r"my\s+income(?:\s+is)?|income(?:\s+is)?|it\s+is|it's|around|about|approximately|"
        r"ನನ್ನ\s+(?:ಕುಟುಂಬದ\s+)?(?:ವಾರ್ಷಿಕ\s+)?ಆದಾಯ(?:\s+ಏನು)?|ಸುಮಾರು|ಅಂದಾಜು)\s*",
        "",
        cleaned,
        count=1,
    )
    cleaned = re.sub(r"(?:₹|rs\.?|inr|rupees?|ರೂ\.?|ರೂಪಾಯಿಗಳು|ರೂಪಾಯಿ)", " ", cleaned)
    # Normalize Indian/Western comma grouping such as 1,20,000.
    cleaned = re.sub(r"(?<=\d),(?=\d)", "", cleaned)
    cleaned = _normalize_spaces(cleaned)
    if not cleaned:
        return None

    negative = bool(re.match(r"^[-−]\s*\d", cleaned))
    if negative:
        cleaned = cleaned.lstrip("-− ")

    cleaned = re.sub(
        r"(\d+)\.(\d+)\s*(thousands?|lakhs?|lacs?|millions?|crores?|billion?s?|ಸಾವಿರದ?|ಲಕ್ಷದ?|ಕೋಟಿಯ?)",
        _replace_decimal_scale,
        cleaned,
    )

    # If there is a single plain number, use it directly.
    direct = re.fullmatch(r"\D*(\d+)\D*", cleaned)
    if direct:
        return ("-" if negative else "") + direct.group(1)

    tokens = re.findall(r"\d+|[\w\u0C80-\u0CFF]+", cleaned, flags=re.UNICODE)
    value = _parse_number_tokens(tokens)
    if value is None:
        return None
    if negative:
        value = -value
    return str(value)


def _normalize_phone_digits(digits: str) -> str:
    if len(digits) == 13 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    return digits


def _normalize_bank_digits(digits: str) -> str:
    return digits


def _expand_year(year: int) -> int:
    if year >= 100:
        return year
    current_yy = date.today().year % 100
    return 2000 + year if year <= current_yy else 1900 + year


def _make_iso_date(day: int, month: int, year: int) -> str:
    """Return a DD/MM/YYYY candidate; validation reports impossible/future dates."""
    year = _expand_year(year)
    return f"{day:02d}/{month:02d}/{year}"


def _remove_month(text: str) -> tuple[str, int | None]:
    month: int | None = None

    def repl(match: re.Match[str]) -> str:
        nonlocal month
        if month is None:
            month = _MONTHS[match.group(1).casefold()]
        return " "

    return _MONTH_RE.sub(repl, text), month


def _replace_ordinals(text: str) -> str:
    text = _ORDINAL_RE.sub(lambda match: str(_ORDINALS[match.group(1).casefold()]), text)
    return re.sub(
        r"(?<!\d)(\d{1,2})(?:st|nd|rd|th)(?![\w])",
        lambda match: match.group(1),
        text,
        flags=re.IGNORECASE,
    )


def _replace_spoken_number_runs(text: str) -> str:
    """Replace runs of spoken number words, leaving Arabic digits untouched."""
    token_re = re.compile(r"[A-Za-z]+(?:['’\-][A-Za-z]+)*|[\u0C80-\u0CFF]+|\d+", re.UNICODE)
    tokens = list(token_re.finditer(text))
    if not tokens:
        return text

    replacements: list[tuple[int, int, str]] = []
    run: list[re.Match[str]] = []

    def flush() -> None:
        nonlocal run
        if not run:
            return
        words = [match.group(0) for match in run]
        values = [_normalize_number_word(word) for word in words]
        if any(value is not None for value in values):
            parsed = _parse_number_tokens(words)
            if parsed is not None:
                # A run of individual digit words is usually read as a sequence.
                if (
                    len(words) >= 3
                    and all(value is not None and 0 <= value <= 9 for value in values)
                ):
                    replacement = "".join(str(value) for value in values)
                else:
                    replacement = str(parsed)
                replacements.append((run[0].start(), run[-1].end(), replacement))
        run = []

    for token in tokens:
        raw = token.group(0)
        normalized = raw.casefold().strip(".,!?;:()[]")
        is_number = normalized.isdigit() or _normalize_number_word(normalized) is not None
        is_connector = normalized in _CONNECTORS

        if is_number and not normalized.isdigit():
            if run:
                gap = text[run[-1].end() : token.start()]
                if not re.fullmatch(r"\s*", gap):
                    flush()
            run.append(token)
        elif is_connector and run:
            gap = text[run[-1].end() : token.start()]
            if re.fullmatch(r"\s*", gap):
                run.append(token)
            else:
                flush()
        else:
            flush()

    flush()
    for start, end, replacement in reversed(replacements):
        text = text[:start] + replacement + text[end:]
    return text


def _extract_date(text: str) -> str | None:
    cleaned = _strip_polite(_clean_transcript(text))
    cleaned = re.sub(
        r"^(?:my\s+)?(?:date\s+of\s+birth|dob|birthday)(?:\s+is)?|"
        r"^i\s+(?:was\s+)?born\s+on|^born\s+on|"
        r"^ನನ್ನ\s+(?:ಹುಟ್ಟಿದ\s+ದಿನಾಂಕ|ಜನ್ಮ\s+ದಿನಾಂಕ)(?:\s+ಏನು)?|"
        r"^ನಾನು\s+ಜನಿಸಿದ್ದು|^ಜನಿಸಿದ\s+ದಿನಾಂಕ\s*",
        "",
        cleaned,
        count=1,
        flags=re.IGNORECASE,
    ).strip(" ,;:-")

    iso = re.search(r"(?<!\d)(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})(?!\d)", cleaned)
    if iso:
        return _make_iso_date(int(iso.group(3)), int(iso.group(2)), int(iso.group(1)))

    numeric = re.search(
        r"(?<!\d)(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})(?!\d)", cleaned
    )
    if numeric:
        first, second, year = (int(part) for part in numeric.groups())
        if first > 12 >= second:
            day, month = first, second
        elif second > 12 >= first:
            day, month = second, first
        else:
            day, month = first, second
        return _make_iso_date(day, month, year)

    spaced = re.search(
        r"(?<!\d)(\d{1,2})\s+(\d{1,2})\s+(\d{2,4})(?!\d)", cleaned
    )
    if spaced:
        return _make_iso_date(
            int(spaced.group(1)), int(spaced.group(2)), int(spaced.group(3))
        )

    no_month_text, month = _remove_month(cleaned)
    no_month_text = _replace_ordinals(no_month_text)
    no_month_text = _replace_spoken_number_runs(no_month_text)
    numbers = [int(number) for number in re.findall(r"\d+", no_month_text)]

    if month is not None:
        if len(numbers) == 2:
            day, year = numbers
        elif len(numbers) == 3:
            day, month, year = numbers
        elif len(numbers) == 1 and len(str(numbers[0])) == 8:
            digits = str(numbers[0])
            return _make_iso_date(int(digits[:2]), int(digits[2:4]), int(digits[4:]))
        elif len(numbers) == 1 and len(str(numbers[0])) == 6:
            digits = str(numbers[0])
            return _make_iso_date(int(digits[:2]), int(digits[2:4]), int(digits[4:]))
        else:
            return None
        return _make_iso_date(day, month, year)

    if len(numbers) == 1:
        digits = str(numbers[0])
        if len(digits) == 8:
            return _make_iso_date(int(digits[:2]), int(digits[2:4]), int(digits[4:]))
        if len(digits) == 6:
            return _make_iso_date(int(digits[:2]), int(digits[2:4]), int(digits[4:]))
    if len(numbers) == 3:
        return _make_iso_date(numbers[0], numbers[1], numbers[2])
    return None


# ---------------------------------------------------------------------------
# Field-specific extraction
# ---------------------------------------------------------------------------


def _extract_gender(text: str) -> str | None:
    cleaned = _strip_polite(_clean_transcript(text)).casefold()
    cleaned = re.sub(
        r"^(?:my\s+gender\s+is|gender\s+is|i\s+am|i'm|i\s+identify\s+as|"
        r"ನನ್ನ\s+ಲಿಂಗ|ಲಿಂಗ|ನಾನು)\s*",
        "",
        cleaned,
        count=1,
    ).strip(" .,!?:;")
    checks = [
        (
            ("prefer not to say", "rather not say", "no answer", "ಹೇಳಲು ಇಷ್ಟವಿಲ್ಲ", "ಹೇಳಲು ಬಯಸುವುದಿಲ್ಲ"),
            "Prefer not to say",
        ),
        (("female", "woman", "girl", "ಮಹಿಳೆ", "ಹೆಣ್ಣು", "ಸ್ತ್ರೀ"), "Female"),
        (("male", "man", "boy", "ಪುರುಷ", "ಗಂಡು"), "Male"),
        (("other", "non binary", "non-binary", "transgender", "ಇತರೆ", "ಇತರ"), "Other"),
    ]
    for phrases, value in checks:
        for phrase in phrases:
            if re.search(r"(?<![\w])" + re.escape(phrase) + r"(?![\w])", cleaned):
                return value
    return None


def _normalize_select(field: dict[str, Any], text: str) -> str | None:
    if field["id"] == "gender":
        gender = _extract_gender(text)
        if gender:
            return gender

    cleaned = _strip_polite(_clean_transcript(text)).casefold()
    for option in field.get("options", []):
        labels = [option["value"], option.get("label_en", ""), option.get("label_kn", "")]
        for label in labels:
            if label and label.casefold() in cleaned:
                return option["value"]
    return None


def _normalize_candidate(field: dict[str, Any], text: str, language: str) -> str | None:
    """Turn any extractor's output into the form's canonical value."""
    if not text:
        return None
    field_type = field.get("type")
    field_format = field.get("format")
    field_id = field["id"]

    if field_type == "select":
        return _normalize_select(field, text)
    if field_format == "date" or field_type == "date":
        return _extract_date(text)
    if field_format == "digit-groups":
        digits = _extract_digit_sequence(text)
        if field_id == "phone_number":
            digits = _normalize_phone_digits(digits)
        else:
            digits = _normalize_bank_digits(digits)
        return digits or None
    if field_format == "currency" or field_type == "number":
        return _parse_amount(text)
    return _clean_text_answer(field, text)


def normalize_candidate(field: dict[str, Any], text: str, language: str) -> str | None:
    """Public normalizer shared by extraction and PDF validation."""
    return _normalize_candidate(field, text, language)


class RuleBasedExtractor:
    """Offline extractor used by default and whenever the optional AI fails."""

    name = "rules"

    def extract(
        self, field: dict[str, Any], transcript: str, language: str
    ) -> str | None:
        return _normalize_candidate(field, transcript, language)


# ---------------------------------------------------------------------------
# Optional Gemini adapter
# ---------------------------------------------------------------------------


class ExtractionProvider(Protocol):
    name: str

    async def extract(
        self, field: dict[str, Any], transcript: str, language: str
    ) -> str | None: ...


class GeminiExtractor:
    """Optional Gemini provider.

    This is intentionally a thin adapter: the local normalizer and validator
    remain the source of truth, so an API key can improve extraction without
    changing what counts as a valid form value.
    """

    name = "gemini"

    def __init__(self, api_key: str, model: str = "gemini-2.5-flash") -> None:
        self._api_key = api_key.strip()
        self._model = model.strip() or "gemini-2.5-flash"

    async def extract(
        self, field: dict[str, Any], transcript: str, language: str
    ) -> str | None:
        if not self._api_key:
            return None

        options = field.get("options") or []
        allowed = ", ".join(option["value"] for option in options) or "none"
        language_name = "Kannada (may be code-mixed with English)" if language == "kn" else "English"
        prompt = f"""Extract exactly one form field from a spoken answer.

Field: {field.get('label_en')} / {field.get('label_kn')}
Field type: {field.get('type')}
Allowed values: {allowed}
Answer language: {language_name}
Transcript: {transcript}

Rules:
- Return only information clearly stated in the transcript. Never invent details.
- Dates must be DD/MM/YYYY.
- Phone and bank account numbers must contain digits only.
- Annual income must be a number only, without commas or currency words.
- For a select field, return one of the allowed values exactly.
- If the transcript does not contain a usable answer, return an empty string.

Return strict JSON: {{"value": "extracted value"}}"""

        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self._model}:generateContent"
        )
        payload = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0,
                "responseMimeType": "application/json",
            },
        }

        async with httpx.AsyncClient(timeout=12.0) as client:
            response = await client.post(
                url,
                params={"key": self._api_key},
                json=payload,
                headers={"Content-Type": "application/json"},
            )
            response.raise_for_status()
            body = response.json()

        try:
            text = body["candidates"][0]["content"]["parts"][0]["text"]
            text = text.strip()
            if text.startswith("```"):
                text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.IGNORECASE)
            parsed = json.loads(text)
            value = parsed.get("value", "")
            return str(value).strip() if value is not None else None
        except (KeyError, IndexError, TypeError, json.JSONDecodeError):
            return None


# ---------------------------------------------------------------------------
# Validation, formatting, and orchestration
# ---------------------------------------------------------------------------


def _error(field: dict[str, Any], language: str) -> str:
    validation = field.get("validation", {})
    key = "error_kn" if language == "kn" else "error_en"
    return validation.get(key) or validation.get("error_en") or "Invalid value."


def validate_value(field: dict[str, Any], value: str, language: str) -> str | None:
    """Return a localized validation error, or None when the value is valid."""
    rules = field.get("validation", {})
    if value is None or not str(value).strip():
        return _error(field, language)

    value = str(value).strip()

    if field.get("type") == "select":
        allowed = {option["value"] for option in field.get("options", [])}
        return None if value in allowed else _error(field, language)

    pattern = rules.get("pattern")
    if pattern and not re.fullmatch(pattern, value):
        return _error(field, language)

    if field.get("format") == "date" or field.get("type") == "date":
        try:
            parsed = date.fromisoformat(
                f"{value[6:10]}-{value[3:5]}-{value[0:2]}"
            )
        except (ValueError, IndexError):
            return _error(field, language)
        if rules.get("not_future") and parsed > date.today():
            return _error(field, language)

    min_length = rules.get("min_length")
    if min_length is not None and len(value) < int(min_length):
        return _error(field, language)
    max_length = rules.get("max_length")
    if max_length is not None and len(value) > int(max_length):
        return _error(field, language)

    if field.get("type") == "number":
        try:
            numeric = int(value)
        except ValueError:
            return _error(field, language)
        if rules.get("min") is not None and numeric < int(rules["min"]):
            return _error(field, language)
        if rules.get("max") is not None and numeric > int(rules["max"]):
            return _error(field, language)

    digits = rules.get("digits")
    if digits is not None and (not value.isdigit() or len(value) != int(digits)):
        return _error(field, language)

    return None


def _group_digits(value: str, size: int) -> str:
    size = max(1, int(size or 4))
    return " ".join(value[index : index + size] for index in range(0, len(value), size))


def _indian_group(value: str) -> str:
    if not value.isdigit():
        return value
    if len(value) <= 3:
        return value
    last_three = value[-3:]
    rest = value[:-3]
    groups: list[str] = []
    while len(rest) > 2:
        groups.insert(0, rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.insert(0, rest)
    return ",".join(groups + [last_three])


def display_value(field: dict[str, Any], value: str, language: str) -> str:
    if value is None:
        return ""
    if field.get("type") == "select":
        for option in field.get("options", []):
            if option["value"] == value:
                return option["label_kn"] if language == "kn" else option["label_en"]
    if field.get("format") == "digit-groups":
        return _group_digits(value, field.get("group_size", 4))
    if field.get("format") == "currency":
        return _indian_group(value)
    return value


def spoken_value(field: dict[str, Any], value: str, language: str) -> str:
    if value is None:
        return ""
    if field.get("format") == "digit-groups":
        grouped = _group_digits(value, field.get("group_size", 4))
        return ", ".join(" ".join(group) for group in grouped.split(" "))
    if field.get("format") == "date":
        try:
            day, month, year = value.split("/")
            month_name = (
                _MONTH_NAMES_KN[int(month)]
                if language == "kn"
                else _MONTH_NAMES_EN[int(month)]
            )
            return f"{int(day)} {month_name} {year}"
        except (ValueError, KeyError):
            return value
    if field.get("format") == "currency":
        amount = _indian_group(value)
        return f"{amount} ರೂಪಾಯಿ" if language == "kn" else f"{amount} rupees"
    return display_value(field, value, language)


def build_result(
    field: dict[str, Any],
    candidate: str | None,
    language: str,
    provider: str,
) -> dict[str, Any]:
    field_id = field["id"]
    if not candidate:
        return {
            "field_id": field_id,
            "value": None,
            "display_value": "",
            "spoken_value": "",
            "valid": False,
            "error": NOT_UNDERSTOOD[language],
            "provider": provider,
        }

    value = _normalize_candidate(field, candidate, language)
    if value is None:
        return {
            "field_id": field_id,
            "value": None,
            "display_value": "",
            "spoken_value": "",
            "valid": False,
            "error": NOT_UNDERSTOOD[language],
            "provider": provider,
        }

    error = validate_value(field, value, language)
    return {
        "field_id": field_id,
        "value": value,
        "display_value": display_value(field, value, language),
        "spoken_value": spoken_value(field, value, language),
        "valid": error is None,
        "error": error,
        "provider": provider,
    }


class ExtractorService:
    """Tries the optional AI provider, then always falls back to local rules."""

    def __init__(
        self,
        gemini_api_key: str | None = None,
        gemini_model: str = "gemini-2.5-flash",
    ) -> None:
        self._rules = RuleBasedExtractor()
        self._gemini: GeminiExtractor | None = None
        if gemini_api_key:
            self._gemini = GeminiExtractor(gemini_api_key, gemini_model)

    @property
    def mode(self) -> str:
        return "gemini" if self._gemini else "rules"

    async def extract(
        self, field: dict[str, Any], transcript: str, language: str
    ) -> dict[str, Any]:
        transcript = _clean_transcript(transcript)
        language = language if language in LANGUAGES else "en"

        if not transcript:
            return build_result(field, None, language, self.mode)

        if self._gemini:
            try:
                ai_candidate = await self._gemini.extract(field, transcript, language)
            except Exception as exc:  # Network/API errors must never block the form.
                LOGGER.warning(
                    "Optional Gemini extraction failed (%s); using local rules.",
                    type(exc).__name__,
                )
                ai_candidate = None

            if ai_candidate:
                normalized = _normalize_candidate(field, ai_candidate, language)
                if normalized and validate_value(field, normalized, language) is None:
                    return build_result(field, normalized, language, "gemini")

        rule_candidate = self._rules.extract(field, transcript, language)
        return build_result(field, rule_candidate, language, "rules")
