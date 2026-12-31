import sys
import unittest
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

warnings.filterwarnings(
    "ignore", message="Using `httpx` with `starlette.testclient` is deprecated"
)

from fastapi.testclient import TestClient

from backend.main import get_schema, app

client = TestClient(app)

EXPECTED_FIELDS = [
    "full_name",
    "date_of_birth",
    "gender",
    "phone_number",
    "guardian_name",
    "annual_income",
    "institution_name",
    "course_year",
    "residential_address",
    "bank_account_number",
]

EN_VALUES = {
    "full_name": "Ravi Kumar",
    "date_of_birth": "15/08/2005",
    "gender": "Male",
    "phone_number": "9876543210",
    "guardian_name": "Suresh Kumar",
    "annual_income": "120000",
    "institution_name": "Government Arts College",
    "course_year": "B.Sc Computer Science, 2nd year",
    "residential_address": "12 MG Road, Bengaluru 560001",
    "bank_account_number": "123456789012",
}

KN_VALUES = {
    "full_name": "ರವಿ ಕುಮಾರ್",
    "date_of_birth": "15/08/2005",
    "gender": "ಪುರುಷ",
    "phone_number": "9876543210",
    "guardian_name": "ಸುರೇಶ್ ಕುಮಾರ್",
    "annual_income": "120000",
    "institution_name": "ಸರ್ಕಾರಿ ಕಲಾ ಕಾಲೇಜು",
    "course_year": "ಬಿ.ಎಸ್ಸಿ ಕಂಪ್ಯೂಟರ್ ಸೈನ್ಸ್, 2ನೇ ವರ್ಷ",
    "residential_address": "12 ಎಂ.ಜಿ. ರಸ್ತೆ, ಬೆಂಗಳೂರು 560001",
    "bank_account_number": "123456789012",
}

SECURITY_HEADERS = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    "permissions-policy": "microphone=(self), camera=(), geolocation=()",
}


class FrontendRouteTests(unittest.TestCase):
    def test_index_served_with_external_assets_only(self):
        response = client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.headers["content-type"].startswith("text/html"))
        self.assertEqual(response.headers["cache-control"], "no-cache")
        body = response.text

        i18n_pos = body.find('<script src="/static/i18n.js"')
        app_pos = body.find('<script src="/static/app.js"')
        self.assertGreater(i18n_pos, -1)
        self.assertGreater(app_pos, i18n_pos)
        self.assertIn('<link rel="stylesheet" href="/static/styles.css">', body)
        self.assertIn('data-i18n="', body)
        self.assertNotIn("<style", body.lower())
        self.assertNotRegex(body, r"<script(?![^>]*\bsrc=)[^>]*>")
        self.assertNotIn("http://", body)
        self.assertNotIn("https://", body)

    def test_static_assets_served(self):
        for path, content_type in (
            ("/static/app.js", "javascript"),
            ("/static/i18n.js", "javascript"),
            ("/static/styles.css", "text/css"),
            ("/static/favicon.svg", "image/svg+xml"),
        ):
            with self.subTest(path=path):
                response = client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertIn(content_type, response.headers["content-type"])
                self.assertGreater(len(response.content), 100)

    def test_csp_and_security_headers(self):
        for path in ("/", "/api/health", "/static/app.js"):
            with self.subTest(path=path):
                response = client.get(path)
                csp = response.headers["content-security-policy"]
                self.assertIn("default-src 'self'", csp)
                self.assertIn("script-src 'self'", csp)
                self.assertIn("style-src 'self'", csp)
                self.assertNotIn("'unsafe-inline'", csp)
                self.assertNotIn("'unsafe-eval'", csp)
                for header, expected in SECURITY_HEADERS.items():
                    self.assertEqual(response.headers[header], expected)

    def test_frontend_uses_no_browser_persistence_or_recording(self):
        combined = ""
        for path in ("/static/app.js", "/static/i18n.js"):
            combined += client.get(path).text
        for forbidden in (
            "localStorage",
            "sessionStorage",
            "indexedDB",
            "document.cookie",
            "MediaRecorder",
            "getUserMedia",
        ):
            with self.subTest(forbidden=forbidden):
                self.assertNotIn(forbidden, combined)


class ApiTests(unittest.TestCase):
    def test_health(self):
        response = client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["status"], "ok")
        self.assertIn(body["extractor"], {"rules", "gemini"})
        self.assertEqual(body["languages"], ["en", "kn"])

    def test_schema_has_exact_ten_fields_in_order(self):
        response = client.get("/api/schema")
        self.assertEqual(response.status_code, 200)
        schema = response.json()
        self.assertEqual([field["id"] for field in schema["fields"]], EXPECTED_FIELDS)
        self.assertEqual(schema, get_schema())
        for field in schema["fields"]:
            with self.subTest(field=field["id"]):
                for key in (
                    "label_en",
                    "label_kn",
                    "question_en",
                    "question_kn",
                    "hint_en",
                    "hint_kn",
                    "placeholder_en",
                    "placeholder_kn",
                    "type",
                    "validation",
                ):
                    self.assertIn(key, field)
                self.assertTrue(field["validation"]["error_en"])
                self.assertTrue(field["validation"]["error_kn"])

    def test_api_responses_are_not_cacheable(self):
        for method, path, payload in (
            ("get", "/api/health", None),
            ("get", "/api/schema", None),
            (
                "post",
                "/api/extract",
                {
                    "field_id": "full_name",
                    "transcript": "My name is Ravi Kumar",
                    "language": "en",
                },
            ),
        ):
            with self.subTest(path=path):
                if method == "get":
                    response = client.get(path)
                else:
                    response = client.post(path, json=payload)
                self.assertEqual(response.headers["cache-control"], "no-store")
                self.assertEqual(response.headers["pragma"], "no-cache")
                self.assertEqual(response.headers["expires"], "0")

    def test_extract_english(self):
        cases = [
            ("full_name", "My name is Ravi Kumar", "Ravi Kumar"),
            ("date_of_birth", "fifteenth of August two thousand and five", "15/08/2005"),
            ("gender", "I am female", "Female"),
            ("phone_number", "my number is 98765 43210", "9876543210"),
            ("guardian_name", "My father's name is Suresh Kumar", "Suresh Kumar"),
            ("annual_income", "one lakh twenty thousand rupees", "120000"),
            (
                "institution_name",
                "I study at Government Arts College",
                "Government Arts College",
            ),
            (
                "course_year",
                "I am studying B.Sc Computer Science, 2nd year",
                "B.Sc Computer Science, 2nd year",
            ),
            (
                "residential_address",
                "My address is 12 MG Road, Bengaluru 560001",
                "12 MG Road, Bengaluru 560001",
            ),
            ("bank_account_number", "1234 5678 9012", "123456789012"),
        ]
        for field_id, transcript, expected in cases:
            with self.subTest(field_id=field_id):
                response = client.post(
                    "/api/extract",
                    json={
                        "field_id": field_id,
                        "transcript": transcript,
                        "language": "en",
                    },
                )
                self.assertEqual(response.status_code, 200)
                body = response.json()
                self.assertEqual(body["field_id"], field_id)
                self.assertTrue(body["valid"], body)
                self.assertEqual(body["value"], expected)
                self.assertIn(body["provider"], {"rules", "gemini"})
                self.assertEqual(
                    set(body),
                    {
                        "field_id",
                        "value",
                        "display_value",
                        "spoken_value",
                        "valid",
                        "error",
                        "provider",
                    },
                )

    def test_extract_kannada(self):
        cases = [
            ("full_name", "ನನ್ನ ಹೆಸರು ರವಿ ಕುಮಾರ್", "ರವಿ ಕುಮಾರ್"),
            (
                "date_of_birth",
                "ಹದಿನೈದನೇ ಆಗಸ್ಟ್ ಎರಡು ಸಾವಿರದ ಐದು",
                "15/08/2005",
            ),
            ("gender", "ನಾನು ಮಹಿಳೆ", "Female"),
            (
                "phone_number",
                "ನನ್ನ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಒಂಬತ್ತು ಎಂಟು ಏಳು ಆರು ಐದು ನಾಲ್ಕು ಮೂರು ಎರಡು ಒಂದು ಸೊನ್ನೆ",
                "9876543210",
            ),
            ("guardian_name", "ನನ್ನ ತಂದೆಯ ಹೆಸರು ಸುರೇಶ್ ಕುಮಾರ್", "ಸುರೇಶ್ ಕುಮಾರ್"),
            ("annual_income", "ಒಂದು ಲಕ್ಷ ಇಪ್ಪತ್ತು ಸಾವಿರ ರೂಪಾಯಿ", "120000"),
            (
                "institution_name",
                "ನನ್ನ ಕಾಲೇಜಿನ ಹೆಸರು ಸರ್ಕಾರಿ ಕಲಾ ಕಾಲೇಜು",
                "ಸರ್ಕಾರಿ ಕಲಾ ಕಾಲೇಜು",
            ),
            (
                "course_year",
                "ನಾನು ಬಿ.ಎಸ್ಸಿ ಕಂಪ್ಯೂಟರ್ ಸೈನ್ಸ್ ಎರಡನೇ ವರ್ಷ ಓದುತ್ತಿದ್ದೇನೆ",
                "ಬಿ.ಎಸ್ಸಿ ಕಂಪ್ಯೂಟರ್ ಸೈನ್ಸ್ ಎರಡನೇ ವರ್ಷ",
            ),
            (
                "residential_address",
                "ನನ್ನ ವಿಳಾಸ 12 ಎಂ.ಜಿ. ರಸ್ತೆ, ಬೆಂಗಳೂರು 560001",
                "12 ಎಂ.ಜಿ. ರಸ್ತೆ, ಬೆಂಗಳೂರು 560001",
            ),
            ("bank_account_number", "1234 5678 9012", "123456789012"),
        ]
        for field_id, transcript, expected in cases:
            with self.subTest(field_id=field_id):
                response = client.post(
                    "/api/extract",
                    json={
                        "field_id": field_id,
                        "transcript": transcript,
                        "language": "kn",
                    },
                )
                self.assertEqual(response.status_code, 200)
                body = response.json()
                self.assertTrue(body["valid"], body)
                self.assertEqual(body["value"], expected)

    def test_invalid_date_returns_field_error(self):
        for language, expected in (
            ("en", "Please use a real date in DD/MM/YYYY format."),
            ("kn", "ದಯವಿಟ್ಟು DD/MM/YYYY ರೂಪದಲ್ಲಿ ಸರಿಯಾದ ದಿನಾಂಕ ನೀಡಿ."),
        ):
            with self.subTest(language=language):
                response = client.post(
                    "/api/extract",
                    json={
                        "field_id": "date_of_birth",
                        "transcript": "31/02/2005",
                        "language": language,
                    },
                )
                self.assertEqual(response.status_code, 200)
                body = response.json()
                self.assertFalse(body["valid"])
                self.assertEqual(body["error"], expected)
                self.assertEqual(body["value"], "31/02/2005")

    def test_extract_unknown_field(self):
        response = client.post(
            "/api/extract",
            json={"field_id": "not_a_field", "transcript": "hello", "language": "en"},
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), {"detail": "Unknown form field."})

    def test_validation_errors_do_not_echo_transcript(self):
        secret = "PRIVATE-ANSWER-" * 200
        response = client.post(
            "/api/extract",
            json={
                "field_id": "full_name",
                "transcript": secret,
                "language": "en",
            },
        )
        self.assertEqual(response.status_code, 422)
        detail = response.json()["detail"]
        self.assertTrue(detail)
        self.assertTrue(all("loc" in error for error in detail))
        self.assertNotIn("PRIVATE-ANSWER", response.text)

    def test_generate_pdf_requires_all_valid_fields(self):
        response = client.post("/api/generate-pdf", json={"language": "en", "values": {}})
        self.assertEqual(response.status_code, 422)
        detail = response.json()["detail"]
        self.assertEqual(
            detail["message"],
            "Please correct the highlighted fields before downloading.",
        )
        self.assertEqual(set(detail["errors"]), set(EXPECTED_FIELDS))

    def test_generate_pdf_reports_specific_date_error(self):
        values = dict(EN_VALUES, date_of_birth="31/02/2005")
        response = client.post("/api/generate-pdf", json={"language": "en", "values": values})
        self.assertEqual(response.status_code, 422)
        errors = response.json()["detail"]["errors"]
        self.assertEqual(errors, {
            "date_of_birth": "Please use a real date in DD/MM/YYYY format."
        })

    def test_generate_pdf_rejects_unknown_fields_without_echoing_values(self):
        values = dict(EN_VALUES)
        values["secret_field"] = "PRIVATE-VALUE"
        response = client.post("/api/generate-pdf", json={"language": "en", "values": values})
        self.assertEqual(response.status_code, 422)
        detail = response.json()["detail"]
        self.assertEqual(detail["fields"], ["secret_field"])
        self.assertNotIn("PRIVATE-VALUE", response.text)

    def test_generate_pdf_rejects_oversized_value_without_echoing_it(self):
        secret = "SECRET" * 150
        values = dict(EN_VALUES, full_name=secret)
        response = client.post("/api/generate-pdf", json={"language": "en", "values": values})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(
            response.json()["detail"]["errors"],
            {"full_name": "Value is too long."},
        )
        self.assertNotIn("SECRETSECRET", response.text)

    def test_generate_pdf_english_and_kannada(self):
        for language, values in (("en", EN_VALUES), ("kn", KN_VALUES)):
            with self.subTest(language=language):
                response = client.post(
                    "/api/generate-pdf",
                    json={"language": language, "values": values},
                )
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.headers["content-type"], "application/pdf")
                self.assertEqual(
                    response.headers["content-disposition"],
                    'attachment; filename="VoiceForm_Scholarship_Application.pdf"',
                )
                self.assertEqual(response.headers["cache-control"], "no-store")
                pdf = response.content
                self.assertTrue(pdf.startswith(b"%PDF-"))
                self.assertIn(b"%%EOF", pdf[-64:])
                self.assertEqual(
                    int(response.headers["content-length"]), len(pdf)
                )
                self.assertGreater(len(pdf), 10_000)


if __name__ == "__main__":
    unittest.main()
