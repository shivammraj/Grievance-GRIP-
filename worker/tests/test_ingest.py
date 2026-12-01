"""Unit tests for GRIP ingestion, PII redaction, language detection, and grid bucketing."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ingest import detect_language, hash_citizen, normalize_text, redact_pii, to_grid_cell


def test_hindi_names_and_honorifics_redacted():
    text = "शिकायतकर्ता श्री मोहन लाल ने बताया कि कचरा गाड़ी नहीं आई।"
    redacted, counts = redact_pii(text)
    assert "मोहन लाल" not in redacted
    assert "[NAME]" in redacted
    assert counts["name"] >= 1


def test_english_honorific_and_phone_formats():
    text = (
        "Caller Mr Ramesh Sharma mob +91 9876543210 and 88776 65544, ID 2345 6789 0123, pin 462016."
    )
    redacted, counts = redact_pii(text)
    assert "Ramesh Sharma" not in redacted
    assert "9876543210" not in redacted
    assert "88776 65544" not in redacted
    assert "2345 6789 0123" not in redacted
    assert "462016" not in redacted
    assert "[NAME]" in redacted
    assert "[PHONE]" in redacted
    assert "[ID]" in redacted
    assert "[PIN]" in redacted
    assert counts["phone"] == 2


def test_hinglish_detection_and_normalization():
    text = "Pichle   3 din se pani nahi aa raha hai, gali mein   lite bhi band hai."
    norm = normalize_text(text)
    assert "paani" in norm
    assert "light" in norm
    assert "  " not in norm
    assert detect_language(norm) == "hinglish"


def test_hindi_and_english_detection():
    assert detect_language("हमारे वार्ड में तीन दिन से पानी नहीं आ रहा है।") == "hi"
    assert detect_language("Streetlight is not working near the park.") == "en"


def test_citizen_hash_and_grid_cell_hide_raw_values():
    h1 = hash_citizen("CIT-12345", salt="test-salt")
    h2 = hash_citizen("CIT-12345", salt="test-salt")
    assert h1 == h2
    assert "12345" not in h1
    cell = to_grid_cell(23.216712, 77.434498)
    assert cell == "CELL_23.22_77.43"
