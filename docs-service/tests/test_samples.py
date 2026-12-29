import time
from io import BytesIO
from pathlib import Path

import pytest

from fastapi.testclient import TestClient
from openpyxl import Workbook

from app.extract import extract
from app.main import app
from app.sandbox import limited

SAMPLES = Path(__file__).parent.parent / "samples"


def read(name):
    return extract((SAMPLES / f"{name}.xlsx").read_bytes(), "USD", "PART-001")["lines"]


def flags(lines):
    """{(row, field): reasons} for every flagged field."""
    return {(row, name): f["reasons"] for row, line in enumerate(lines) for name, f in line.items() if f["reasons"]}


def test_clean_sample_has_no_flags():
    lines = read("clean")
    assert flags(lines) == {}
    assert lines[0]["total_unit_price"]["value"] == 100
    assert lines[0]["material"]["confidence"] == 1.0


def test_renamed_and_reordered_columns_are_mapped():
    lines = read("reordered")
    assert flags(lines) == {}
    values = {name: field["value"] for name, field in lines[0].items()}
    assert values == {
        "part_number": "PART-001", "material": 40, "process": 25, "overhead": 10, "tooling": 5,
        "logistics": 8, "margin": 12, "total_unit_price": 100, "currency": "USD",
    }
    assert lines[0]["material"]["confidence"] < 1.0


def test_messy_sample_flags_exactly_what_is_wrong():
    assert flags(read("messy")) == {
        (0, "total_unit_price"): ["does not match its parts, which add up to 100.0"],
        (0, "currency"): ["differs from the RFQ currency USD"],
        (1, "part_number"): ["not the part on this RFQ (PART-001)"],
        (1, "material"): ["missing"],
        (1, "tooling"): ["not a readable number: 'TBD'"],
        (1, "total_unit_price"): ["cannot be checked: a cost is missing"],
    }


def test_a_broken_file_is_refused_with_a_reason():
    res = TestClient(app).post("/extract?currency=USD", content=b"PK not really a workbook")
    assert res.status_code == 422
    assert res.json()["detail"] == "The file could not be read as an Excel workbook"


def workbook(*rows, sheets=1):
    book = Workbook()
    for row in rows:
        book.active.append(row)
    for _ in range(sheets - 1):
        book.create_sheet()
    out = BytesIO()
    book.save(out)
    return out.getvalue()


HEADER = ["Part Number", "Material", "Currency"]


def test_long_text_is_cut_short():
    line = extract(workbook(HEADER, ["P" * 5000, 1, "USD"]), "USD")["lines"][0]
    assert len(line["part_number"]["value"]) == 43


@pytest.mark.parametrize(
    "content, message",
    [
        (workbook(HEADER, ["P", 1, "USD"], sheets=11), "more than 10 sheets"),
        (workbook(HEADER, *[["P", 1, "USD"]] * 101), "more than 100 rows"),
    ],
)
def test_oversized_workbooks_are_refused(content, message):
    with pytest.raises(ValueError, match=message):
        extract(content, "USD")


def test_slow_work_is_killed():
    with pytest.raises(ValueError, match="too long"):
        limited(time.sleep, (60,), seconds=1)


def test_work_that_needs_too_much_memory_is_refused():
    with pytest.raises(ValueError, match="too much memory"):
        limited(bytearray, (1024**3,))


def test_a_sample_still_reads_through_the_sandbox():
    res = TestClient(app).post("/extract?currency=USD", content=(SAMPLES / "clean.xlsx").read_bytes())
    assert res.status_code == 200
    assert res.json()["lines"][0]["total_unit_price"]["value"] == 100
