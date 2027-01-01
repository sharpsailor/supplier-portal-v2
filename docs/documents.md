# Reading cost breakdown workbooks

## Flow

```mermaid
sequenceDiagram
    participant W as Worker (in the API)
    participant DB as MongoDB
    participant D as Document service (Python)
    actor B as Buyer
    W->>D: healthy?
    W->>DB: claim a pending job
    W->>D: POST /extract (workbook, RFQ currency, part number)
    D-->>W: rows, each field with value, confidence, reasons
    W->>DB: save rows, job done, audit (one transaction)
    B->>DB: reads rows and corrects (through the API)
```

## Job states

```mermaid
stateDiagram-v2
    [*] --> pending : upload
    pending --> processing : worker claims it
    processing --> done
    processing --> pending : temporary error (under 3 attempts) or service down
    processing --> failed : unreadable file, or 3 attempts
    failed --> pending : manager retries
```

When a job fails after three attempts, the manager is mailed. An unreadable file sends no mail: the supplier sees the reason.
While the service is down nothing is claimed, so no attempts are used. An attempt is given back only if the file never reached the service, so a file that crashes it fails after 3. The supplier sees `received` with `delayed: true`.

## How a field is read

| Step | Rule |
| --- | --- |
| Find the table | The row, on any sheet, with the most known column names |
| Map a column | Exact name 1.0, known other name 0.9, close spelling at most 0.8 and flagged |
| Read a number | `1,234.50` is accepted and flagged as text. `12,50` is unclear, so no value |
| Check | Missing, total differs from its six parts, currency differs from the RFQ, other part number, negative, two columns alike |

## Buyer correction

`PUT /files/:id/corrections` with `{line, field, value}`. The value read stays; the correction, who and when are stored beside it, and an audit entry is written.
Suppliers cannot see extracted values or corrections.

## Samples (`docs-service/samples`)

| File | Expected flags |
| --- | --- |
| `clean.xlsx` | None |
| `reordered.xlsx` | None, columns renamed and moved |
| `messy.xlsx` | Total mismatch, currency, unknown part, missing and unreadable values |

`template.xlsx` is the empty template. `python make_samples.py` writes all four.

## Limits

- At most 10 sheets, 100 rows, 1,000 rows and 50 columns read per sheet, 50 MB unpacked, text cut to 40 characters.
- Each file is read in its own process, one at a time, killed after 30 seconds or above 400 MB. That file then fails with the reason.
- Excel only. Scanned PDFs are design only.
- Formulas are read from the values Excel saved; a file never calculated shows them as missing.
- No AI model: fixed rules and fuzzy matching of column names.

Routes for the manager: `GET /jobs/failed`, `POST /jobs/:id/retry`.
