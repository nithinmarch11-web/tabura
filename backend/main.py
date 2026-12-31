"""VoiceForm FastAPI application.

Stateless by design: requests are normalized in memory, optional PDFs are
built in memory, and no transcript or form value is written to disk or logged.
"""

from __future__ import annotations

import json
import logging
import os
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .services.ai_extractor import (
    ExtractorService,
    normalize_candidate,
    validate_value,
)
from .services.pdf_generator import generate_application_pdf

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
SCHEMA_PATH = Path(__file__).resolve().parent / "form_schema.json"

load_dotenv(BASE_DIR / ".env")

LOGGER = logging.getLogger("voiceform")

PDF_FILENAME = "VoiceForm_Scholarship_Application.pdf"
MAX_VALUE_LENGTH = 600

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "microphone=(self), camera=(), geolocation=()",
    "Content-Security-Policy": (
        "default-src 'self'; script-src 'self'; style-src 'self'; "
        "img-src 'self' data:; font-src 'self'; connect-src 'self'; "
        "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
    ),
}


@lru_cache(maxsize=1)
def get_schema() -> dict[str, Any]:
    with SCHEMA_PATH.open("r", encoding="utf-8") as handle:
        schema = json.load(handle)
    fields = schema.get("fields", [])
    ids = [field.get("id") for field in fields]
    if len(fields) != 10 or len(set(ids)) != 10:
        raise RuntimeError("form_schema.json must contain exactly 10 unique fields.")
    return schema


@lru_cache(maxsize=1)
def get_field_map() -> dict[str, dict[str, Any]]:
    return {field["id"]: field for field in get_schema()["fields"]}


@lru_cache(maxsize=1)
def get_extractor() -> ExtractorService:
    return ExtractorService(
        gemini_api_key=os.getenv("GEMINI_API_KEY", ""),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
    )


class ExtractRequest(BaseModel):
    field_id: str = Field(min_length=1, max_length=64, pattern=r"^[a-z_]+$")
    transcript: str = Field(min_length=1, max_length=2000)
    language: Literal["en", "kn"] = "en"


class PdfRequest(BaseModel):
    language: Literal["en", "kn"] = "en"
    values: dict[str, str] = Field(default_factory=dict)


app = FastAPI(
    title="VoiceForm",
    description="Voice-first, bilingual form filler for scholarship and bus pass applications.",
    version="1.0.0",
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
)


@app.middleware("http")
async def add_response_headers(request: Request, call_next: Any) -> Response:
    response: Response = await call_next(request)
    for header, value in SECURITY_HEADERS.items():
        response.headers.setdefault(header, value)

    path = request.url.path
    if path.startswith("/api/"):
        # Never allow browsers or proxies to cache form answers or PDFs.
        response.headers["Cache-Control"] = "no-store"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    elif path == "/":
        response.headers["Cache-Control"] = "no-cache"
    return response


@app.exception_handler(RequestValidationError)
async def sanitized_validation_error(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    # Do not echo submitted form values back in validation error payloads.
    errors = [
        {
            "loc": [str(part) for part in error.get("loc", ())],
            "msg": error.get("msg", "Invalid request."),
            "type": error.get("type", "value_error"),
        }
        for error in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": errors})


@app.get("/", include_in_schema=False)
async def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html", media_type="text/html")


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "extractor": get_extractor().mode,
        "languages": ["en", "kn"],
    }


@app.get("/api/schema")
async def schema() -> JSONResponse:
    return JSONResponse(content=get_schema())


@app.post("/api/extract")
async def extract(payload: ExtractRequest) -> JSONResponse:
    field = get_field_map().get(payload.field_id)
    if field is None:
        raise HTTPException(status_code=404, detail="Unknown form field.")

    result = await get_extractor().extract(
        field=field,
        transcript=payload.transcript,
        language=payload.language,
    )
    return JSONResponse(content=result)


@app.post("/api/generate-pdf")
async def generate_pdf(payload: PdfRequest) -> Response:
    schema = get_schema()
    fields = schema["fields"]
    field_ids = {field["id"] for field in fields}

    unknown = sorted(set(payload.values) - field_ids)
    if unknown:
        raise HTTPException(
            status_code=422,
            detail={"message": "Unknown form field(s) were supplied.", "fields": unknown},
        )

    canonical_values: dict[str, str] = {}
    errors: dict[str, str] = {}

    for field in fields:
        field_id = field["id"]
        raw_value = payload.values.get(field_id, "")
        if len(raw_value) > MAX_VALUE_LENGTH:
            errors[field_id] = "Value is too long."
            continue
        normalized = normalize_candidate(field, raw_value, payload.language)
        if normalized is None:
            errors[field_id] = (
                "Please provide a valid value for this field."
                if payload.language == "en"
                else "ದಯವಿಟ್ಟು ಈ ಕ್ಷೇತ್ರಕ್ಕೆ ಸರಿಯಾದ ಮಾಹಿತಿ ನೀಡಿ."
            )
            continue
        validation_error = validate_value(field, normalized, payload.language)
        if validation_error:
            errors[field_id] = validation_error
            continue
        canonical_values[field_id] = normalized

    if errors:
        return JSONResponse(
            status_code=422,
            content={
                "detail": {
                    "message": "Please correct the highlighted fields before downloading.",
                    "errors": errors,
                }
            },
        )

    try:
        pdf_bytes = generate_application_pdf(
            values=canonical_values,
            fields=fields,
            language=payload.language,
        )
    except Exception:
        # Never include user values in server logs.
        LOGGER.exception("PDF generation failed.")
        raise HTTPException(
            status_code=500,
            detail="The PDF could not be generated. Please try again.",
        ) from None

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{PDF_FILENAME}"',
            "Content-Length": str(len(pdf_bytes)),
        },
    )


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.main:app", host="127.0.0.1", port=8000, reload=False)
