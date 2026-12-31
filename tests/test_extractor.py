import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.main import get_field_map
from backend.services.ai_extractor import RuleBasedExtractor, build_result

EXTRACTOR = RuleBasedExtractor()


def extract(field_id, transcript, language="en"):
    field = get_field_map()[field_id]
    candidate = EXTRACTOR.extract(field, transcript, language)
    return build_result(field, candidate, language, "rules")


class EnglishExtractionTests(unittest.TestCase):
    def test_full_name_phrases(self):
        cases = {
            "My name is Ravi Kumar.": "Ravi Kumar",
            "I am Ravi Kumar": "Ravi Kumar",
            "Name is ravi kumar": "Ravi Kumar",
            "ravi kumar": "Ravi Kumar",
            "My name is": None,
        }
        for transcript, expected in cases.items():
            with self.subTest(transcript=transcript):
                result = extract("full_name", transcript)
                self.assertEqual(result["value"], expected)

    def test_guardian_name_phrases(self):
        cases = {
            "My father's name is Suresh Kumar": "Suresh Kumar",
            "My mother is Lakshmi Devi": "Lakshmi Devi",
            "Guardian name is Ramesh": "Ramesh",
            "My guardian is": None,
        }
        for transcript, expected in cases.items():
            with self.subTest(transcript=transcript):
                result = extract("guardian_name", transcript)
                self.assertEqual(result["value"], expected)

    def test_institution_and_course_and_address(self):
        self.assertEqual(
            extract("institution_name", "I study at Government Arts College")["value"],
            "Government Arts College",
        )
        self.assertEqual(
            extract("course_year", "I am studying B.Sc Computer Science, 2nd year")[
                "value"
            ],
            "B.Sc Computer Science, 2nd year",
        )
        self.assertEqual(
            extract("residential_address", "My address is 12 MG Road, Bengaluru 560001")[
                "value"
            ],
            "12 MG Road, Bengaluru 560001",
        )

    def test_dates(self):
        valid_cases = {
            "15/08/2005": "15/08/2005",
            "15-08-2005": "15/08/2005",
            "2005-08-15": "15/08/2005",
            "15.08.2005": "15/08/2005",
            "08/15/2005": "15/08/2005",
            "born on 15th August 2005": "15/08/2005",
            "I was born on fifteenth of August two thousand and five": "15/08/2005",
            "15 August 2005": "15/08/2005",
            "August 15, 2005": "15/08/2005",
            "15082005": "15/08/2005",
            "150805": "15/08/2005",
            "date of birth is 15/08/2005": "15/08/2005",
        }
        for transcript, expected in valid_cases.items():
            with self.subTest(transcript=transcript):
                result = extract("date_of_birth", transcript)
                self.assertTrue(result["valid"], result)
                self.assertEqual(result["value"], expected)
                self.assertEqual(result["display_value"], expected)
                self.assertEqual(result["spoken_value"], "15 August 2005")

    def test_address_and_month_plus_digits(self):
        self.assertEqual(extract("date_of_birth", "15 08 2005")["value"], "15/08/2005")
        self.assertEqual(
            extract("date_of_birth", "fifteenth August two thousand five")["value"],
            "15/08/2005",
        )

    def test_invalid_and_future_dates_are_field_errors(self):
        for transcript in ("31/02/2005", "15/13/2005", "01/01/2099"):
            with self.subTest(transcript=transcript):
                result = extract("date_of_birth", transcript)
                self.assertFalse(result["valid"])
                self.assertEqual(
                    result["error"],
                    "Please use a real date in DD/MM/YYYY format.",
                )

    def test_gender(self):
        cases = {
            "male": "Male",
            "I am female": "Female",
            "woman": "Female",
            "other": "Other",
            "prefer not to say": "Prefer not to say",
            "I prefer not to say": "Prefer not to say",
        }
        for transcript, expected in cases.items():
            with self.subTest(transcript=transcript):
                result = extract("gender", transcript)
                self.assertTrue(result["valid"], result)
                self.assertEqual(result["value"], expected)

    def test_phone(self):
        cases = {
            "my number is 98765 43210": "9876543210",
            "+91 98765 43210": "9876543210",
            "09876543210": "9876543210",
            "nine eight seven six five four three two one zero": "9876543210",
        }
        for transcript, expected in cases.items():
            with self.subTest(transcript=transcript):
                result = extract("phone_number", transcript)
                self.assertTrue(result["valid"], result)
                self.assertEqual(result["value"], expected)
                self.assertEqual(result["display_value"], "98765 43210")
                self.assertEqual(
                    result["spoken_value"], "9 8 7 6 5, 4 3 2 1 0"
                )

        invalid = extract("phone_number", "my number is 12345")
        self.assertFalse(invalid["valid"])
        self.assertIn("10-digit mobile number", invalid["error"])

    def test_income(self):
        cases = {
            "120000": "120000",
            "1,20,000": "120000",
            "my family income is 1,20,000 rupees": "120000",
            "one lakh twenty thousand": "120000",
            "Two lakh fifty thousand rupees": "250000",
            "1.5 lakh": "150000",
            "120000 rupees": "120000",
        }
        for transcript, expected in cases.items():
            with self.subTest(transcript=transcript):
                result = extract("annual_income", transcript)
                self.assertTrue(result["valid"], result)
                self.assertEqual(result["value"], expected)

        valid = extract("annual_income", "120000")
        self.assertEqual(valid["display_value"], "1,20,000")
        self.assertEqual(valid["spoken_value"], "1,20,000 rupees")

        self.assertFalse(extract("annual_income", "-500")["valid"])
        self.assertFalse(extract("annual_income", "100000001")["valid"])

    def test_bank_account(self):
        cases = {
            "1234 5678 9012": "123456789012",
            "123456789012": "123456789012",
            "one two three four five six seven eight nine zero": "1234567890",
        }
        for transcript, expected in cases.items():
            with self.subTest(transcript=transcript):
                result = extract("bank_account_number", transcript)
                self.assertTrue(result["valid"], result)
                self.assertEqual(result["value"], expected)

        bad = extract("bank_account_number", "1234")
        self.assertFalse(bad["valid"])
        self.assertIn("bank account number", bad["error"])


class KannadaExtractionTests(unittest.TestCase):
    def test_full_name(self):
        cases = {
            "ನನ್ನ ಹೆಸರು ರವಿ ಕುಮಾರ್": "ರವಿ ಕುಮಾರ್",
            "ನನ್ನ ಪೂರ್ಣ ಹೆಸರು ರವಿ ಕುಮಾರ್": "ರವಿ ಕುಮಾರ್",
            "ನಾನು ರವಿ ಕುಮಾರ್": "ರವಿ ಕುಮಾರ್",
            "ನನ್ನ ಹೆಸರು": None,
        }
        for transcript, expected in cases.items():
            with self.subTest(transcript=transcript):
                result = extract("full_name", transcript, "kn")
                self.assertEqual(result["value"], expected)

    def test_guardian_name(self):
        cases = {
            "ನನ್ನ ತಂದೆಯ ಹೆಸರು ಸುರೇಶ್ ಕುಮಾರ್": "ಸುರೇಶ್ ಕುಮಾರ್",
            "ನನ್ನ ಅಪ್ಪನ ಹೆಸರು ಸುರೇಶ್ ಕುಮಾರ್": "ಸುರೇಶ್ ಕುಮಾರ್",
            "ನನ್ನ ತಾಯಿಯ ಹೆಸರು ಲಕ್ಷ್ಮಿ ದೇವಿ": "ಲಕ್ಷ್ಮಿ ದೇವಿ",
            "ನನ್ನ ತಂದೆ ಸುರೇಶ್ ಕುಮಾರ್": "ಸುರೇಶ್ ಕುಮಾರ್",
            "ಪೋಷಕರ ಹೆಸರು ರಮೇಶ್": "ರಮೇಶ್",
            "ನನ್ನ ಪೋಷಕರ ಹೆಸರು ಸುರೇಶ್ ಕುಮಾರ್": "ಸುರೇಶ್ ಕುಮಾರ್",
        }
        for transcript, expected in cases.items():
            with self.subTest(transcript=transcript):
                result = extract("guardian_name", transcript, "kn")
                self.assertEqual(result["value"], expected)

    def test_institution_course_address(self):
        cases = [
            (
                "institution_name",
                "ನನ್ನ ಕಾಲೇಜಿನ ಹೆಸರು ಸರ್ಕಾರಿ ಕಲಾ ಕಾಲೇಜು",
                "ಸರ್ಕಾರಿ ಕಲಾ ಕಾಲೇಜು",
            ),
            (
                "institution_name",
                "ನನ್ನ ಕಾಲೇಜು ಸರ್ಕಾರಿ ಕಲಾ ಕಾಲೇಜು",
                "ಸರ್ಕಾರಿ ಕಲಾ ಕಾಲೇಜು",
            ),
            (
                "institution_name",
                "ನಾನು ಸರ್ಕಾರಿ ಕಲಾ ಕಾಲೇಜು",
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
            (
                "residential_address",
                "ನಾನು ಬೆಂಗಳೂರಿನಲ್ಲಿ ವಾಸಿಸುತ್ತೇನೆ",
                "ಬೆಂಗಳೂರಿನಲ್ಲಿ",
            ),
        ]
        for field_id, transcript, expected in cases:
            with self.subTest(field_id=field_id, transcript=transcript):
                result = extract(field_id, transcript, "kn")
                self.assertEqual(result["value"], expected)

    def test_dates(self):
        valid_cases = {
            "15/08/2005": "15/08/2005",
            "ನನ್ನ ಹುಟ್ಟಿದ ದಿನಾಂಕ 15/08/2005": "15/08/2005",
            "ಹದಿನೈದನೇ ಆಗಸ್ಟ್ ಎರಡು ಸಾವಿರದ ಐದು": "15/08/2005",
            "ಆಗಸ್ಟ್ ಹದಿನೈದು, ಎರಡು ಸಾವಿರದ ಐದು": "15/08/2005",
            "ನಾನು ಜನಿಸಿದ್ದು ಹದಿನೈದನೇ ಆಗಸ್ಟ್ ಎರಡು ಸಾವಿರದ ಐದು": "15/08/2005",
        }
        for transcript, expected in valid_cases.items():
            with self.subTest(transcript=transcript):
                result = extract("date_of_birth", transcript, "kn")
                self.assertTrue(result["valid"], result)
                self.assertEqual(result["value"], expected)
                self.assertEqual(result["spoken_value"], "15 ಆಗಸ್ಟ್ 2005")

    def test_invalid_date_error_is_kannada(self):
        result = extract("date_of_birth", "31/02/2005", "kn")
        self.assertFalse(result["valid"])
        self.assertEqual(
            result["error"],
            "ದಯವಿಟ್ಟು DD/MM/YYYY ರೂಪದಲ್ಲಿ ಸರಿಯಾದ ದಿನಾಂಕ ನೀಡಿ.",
        )

    def test_gender(self):
        cases = {
            "ಪುರುಷ": "Male",
            "ನಾನು ಮಹಿಳೆ": "Female",
            "ಇತರೆ": "Other",
            "ಹೇಳಲು ಇಷ್ಟವಿಲ್ಲ": "Prefer not to say",
        }
        for transcript, expected in cases.items():
            with self.subTest(transcript=transcript):
                result = extract("gender", transcript, "kn")
                self.assertTrue(result["valid"], result)
                self.assertEqual(result["value"], expected)

    def test_phone_and_bank(self):
        phone = extract(
            "phone_number",
            "ನನ್ನ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಒಂಬತ್ತು ಎಂಟು ಏಳು ಆರು ಐದು ನಾಲ್ಕು ಮೂರು ಎರಡು ಒಂದು ಸೊನ್ನೆ",
            "kn",
        )
        self.assertTrue(phone["valid"], phone)
        self.assertEqual(phone["value"], "9876543210")
        self.assertEqual(phone["display_value"], "98765 43210")

        bank = extract("bank_account_number", "1234 5678 9012", "kn")
        self.assertTrue(bank["valid"], bank)
        self.assertEqual(bank["value"], "123456789012")
        self.assertEqual(bank["display_value"], "1234 5678 9012")
        self.assertEqual(
            bank["spoken_value"], "1 2 3 4, 5 6 7 8, 9 0 1 2"
        )

    def test_income(self):
        cases = {
            "ಒಂದು ಲಕ್ಷ ಇಪ್ಪತ್ತು ಸಾವಿರ ರೂಪಾಯಿ": "120000",
            "ಎರಡು ಲಕ್ಷ ಐವತ್ತು ಸಾವಿರ": "250000",
            "ನನ್ನ ಕುಟುಂಬದ ವಾರ್ಷಿಕ ಆದಾಯ 1,20,000 ರೂಪಾಯಿ": "120000",
        }
        for transcript, expected in cases.items():
            with self.subTest(transcript=transcript):
                result = extract("annual_income", transcript, "kn")
                self.assertTrue(result["valid"], result)
                self.assertEqual(result["value"], expected)

        valid = extract("annual_income", "120000", "kn")
        self.assertEqual(valid["display_value"], "1,20,000")
        self.assertEqual(valid["spoken_value"], "1,20,000 ರೂಪಾಯಿ")


if __name__ == "__main__":
    unittest.main()
