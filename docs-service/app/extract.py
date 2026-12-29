"""Reads a cost breakdown workbook: finds the table, maps its columns, checks the figures."""
import io
import re
import zipfile

from openpyxl import load_workbook
from rapidfuzz import fuzz, process

COSTS = ["material", "process", "overhead", "tooling", "logistics", "margin"]
NUMBERS = COSTS + ["total_unit_price"]
FIELDS = ["part_number"] + NUMBERS + ["currency"]

# other names suppliers give the template's columns
SYNONYMS = {
    "part_number": ["part no", "part", "part code", "item number"],
    "material": ["material cost", "raw material", "raw material cost"],
    "process": ["process cost", "processing", "processing cost", "conversion cost"],
    "overhead": ["overheads", "overhead cost"],
    "tooling": ["tooling cost", "tool cost", "tools"],
    "logistics": ["logistics cost", "freight", "transport", "packing and freight"],
    "margin": ["profit", "profit margin", "markup"],
    "total_unit_price": ["total", "unit price", "total price", "unit price total", "price per unit"],
    "currency": ["curr", "ccy"],
}
EXACT = {name.replace("_", " "): name for name in FIELDS}
KNOWN = {alias: field for field, aliases in SYNONYMS.items() for alias in aliases}

MAX_UNPACKED = 50 * 1024 * 1024
# the shared text table is held in memory whole
MAX_SHARED_TEXT = 10 * 1024 * 1024
MAX_SHEETS = 10
MAX_ROWS, MAX_COLUMNS = 1000, 50
# one RFQ has at most 40 parts
MAX_LINES = 100
MAX_TEXT = 40


def clip(value):
    text = str(value).strip()
    return text if len(text) <= MAX_TEXT else text[:MAX_TEXT] + "..."


def normalise(header):
    return " ".join(re.sub(r"[^a-z0-9]+", " ", str(header or "").lower()).split())


def match_header(text):
    """Returns (field, confidence), or None if the column is not one of ours."""
    name = normalise(text)
    if not name:
        return None
    if name in EXACT:
        return EXACT[name], 1.0
    if name in KNOWN:
        return KNOWN[name], 0.9
    choices = {**EXACT, **KNOWN}
    best = process.extractOne(name, choices.keys(), scorer=fuzz.ratio, score_cutoff=80)
    return (choices[best[0]], round(best[1] / 100 * 0.8, 2)) if best else None


def map_columns(row):
    columns = {}
    for index, cell in enumerate(row):
        found = match_header(cell)
        if not found:
            continue
        field, confidence = found
        column = {"index": index, "header": clip(cell), "confidence": confidence, "rivals": []}
        if field in columns:
            keep, other = sorted([columns[field], column], key=lambda c: -c["confidence"])
            keep["rivals"] = (keep["rivals"] + [other["header"]])[:3]
            columns[field] = keep
        else:
            columns[field] = column
    return columns


def parse_number(raw):
    """Returns (number or None, reason for doubt or None)."""
    if raw is None or str(raw).strip() == "":
        return None, "missing"
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        return float(raw), "negative value" if raw < 0 else None
    text = re.sub(r"[A-Z]{3}|[$€£¥\s]", "", str(raw).strip())
    # 1,234.50 is clear; 12,50 could mean two different things
    if re.fullmatch(r"\d{1,3}(,\d{3})+(\.\d+)?|\d+(\.\d+)?", text):
        return float(text.replace(",", "")), "written as text"
    return None, f"not a readable number: {str(raw)[:40]!r}"


def read_line(row, columns, rfq_currency, part_number):
    def cell(field):
        column = columns.get(field)
        return row[column["index"]] if column and column["index"] < len(row) else None

    fields = {}
    for name in FIELDS:
        column = columns.get(name)
        reasons = []
        if not column:
            value, confidence = None, 0.0
            reasons.append("no column for this field")
        else:
            confidence = column["confidence"]
            if confidence < 0.8:
                reasons.append(f"column name unclear: {column['header']!r} read as {name}")
            if column["rivals"]:
                reasons.append(f"more than one column looks like this: {', '.join(column['rivals'])}")
            raw = cell(name)
            if name in NUMBERS:
                value, problem = parse_number(raw)
                if problem:
                    reasons.append(problem)
                    confidence = 0.0 if value is None else min(confidence, 0.7)
            else:
                value = clip(raw) if raw not in (None, "") else None
                if value is None:
                    reasons.append("missing")
                    confidence = 0.0
        fields[name] = {"value": value, "confidence": confidence, "reasons": reasons}

    currency = fields["currency"]
    if currency["value"]:
        currency["value"] = currency["value"].upper()
        if currency["value"] != rfq_currency:
            currency["reasons"].append(f"differs from the RFQ currency {rfq_currency}")

    number = fields["part_number"]
    if part_number and number["value"] and number["value"] != part_number:
        number["reasons"].append(f"not the part on this RFQ ({part_number})")

    total = fields["total_unit_price"]
    costs = [fields[name]["value"] for name in COSTS]
    if total["value"] is not None:
        if any(cost is None for cost in costs):
            total["reasons"].append("cannot be checked: a cost is missing")
        elif abs(sum(costs) - total["value"]) > 0.01:
            total["reasons"].append(f"does not match its parts, which add up to {round(sum(costs), 2)}")
    return fields


def open_workbook(content):
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            # a small file can unpack into something huge
            items = archive.infolist()
            shared = sum(i.file_size for i in items if i.filename.lower().endswith("sharedstrings.xml"))
            if sum(i.file_size for i in items) > MAX_UNPACKED or shared > MAX_SHARED_TEXT:
                raise ValueError("The workbook is too large when unpacked")
        book = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except ValueError:
        raise
    except Exception as error:
        raise ValueError("The file could not be read as an Excel workbook") from error
    if len(book.worksheets) > MAX_SHEETS:
        raise ValueError(f"The workbook has more than {MAX_SHEETS} sheets")
    return book


def find_table(book):
    """The header row with the most known columns. Only one sheet is held at a time."""
    best = None
    for sheet in book.worksheets:
        try:
            rows = list(sheet.iter_rows(max_row=MAX_ROWS, max_col=MAX_COLUMNS, values_only=True))
        except Exception as error:
            raise ValueError("The file could not be read as an Excel workbook") from error
        # the table may sit below a title
        for index, row in enumerate(rows[:30]):
            columns = map_columns(row)
            if len(columns) >= 3 and (not best or len(columns) > len(best[2])):
                best = (rows, index, columns)
    return best


def extract(content, rfq_currency, part_number=None):
    """Returns one entry per part row, each field with a confidence and reasons for doubt."""
    best = find_table(open_workbook(content))
    if not best:
        raise ValueError("No cost breakdown table found")

    rows, header, columns = best
    lines = []
    for row in rows[header + 1 :]:
        if all(row[c["index"]] in (None, "") for c in columns.values() if c["index"] < len(row)):
            if lines:
                break
            continue
        if len(lines) == MAX_LINES:
            raise ValueError(f"The table has more than {MAX_LINES} rows")
        lines.append(read_line(row, columns, rfq_currency, part_number))
    if not lines:
        raise ValueError("The table has no rows filled in")
    return {"lines": lines}
