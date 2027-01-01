# Supplier portal

A portal where a vehicle maker's buyers and their suppliers run requests for quotation: supplier states, bid list approval, deadlines, quote versions, cost breakdown workbooks read by a Python service, and a 3D part viewer with pinned comments.

## Run

Needs Docker with Compose.

```
docker compose up --build
```

Open http://127.0.0.1:8080. Mail sent by the system is shown at http://127.0.0.1:8025 (nothing leaves your machine).
With Make: `make up`, `make dev-down`, `make logs`. Run `make` on its own to list every command.

### Demo users (password `demo1234`)

| User | Role |
| --- | --- |
| buyer@maker.example.com | buyer |
| manager@maker.example.com | manager |
| priya@acme.example.com, ravi@acme.example.com | supplier, Acme Brakes (approved) |
| sales@bolt.example.com | supplier, Bolt Co (active) |
| sales@cedar.example.com | supplier, Cedar Castings (candidate) |
| sales@delta.example.com | supplier, Delta Plastics (blocked) |

Choose the matching user type on the sign-in page.

### Try it

1. Buyer: create an RFQ and send it (below).
2. Supplier: upload `docs-service/samples/messy.xlsx`, watch the status, submit a quote, pin a comment on the model.
3. Buyer: on the RFQ, correct the highlighted figures and answer the comment.
4. Manager: change a supplier's status, read and verify the audit log.

Deadlines can be tested without waiting: see [docs/deadlines.md](docs/deadlines.md).

## Sending an RFQ: 6 clicks

From the RFQ list to a sent RFQ, with the first part and USD already chosen:

| Click | Who | Button |
| --- | --- | --- |
| 1 | Buyer | New RFQ |
| 2 | Buyer | Select all eligible |
| 3 | Buyer | Create and submit for approval |
| 4 | Manager | The RFQ number (waiting ones are listed first) |
| 5 | Manager | Approve |
| 6 | Buyer | Send (on the list row) |

Signing in is not counted. Inviting only some suppliers takes one click for each instead of click 2. A browser test counts these.

**Confirming a quote: 3 clicks.** Supplier, from "My invitations": open the RFQ, click the price field, Submit quote.

## 3D viewer

Orbit, zoom, fit to view, section cut along three axes, comments pinned to the surface. Click a dot to turn the model to it and read its comment; the writer can edit or delete it. Each supplier has its own thread.

Parts: `PART-001` is the Khronos [Toy Car](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/ToyCar) (CC0 1.0). The other three are drawn by `web/scripts/make_models.mjs`. See [api/models/README.md](api/models/README.md).

### Measured (Toy Car, 5.4 MB, 108,936 triangles)

| Measure | Value | Where |
| --- | --- | --- |
| Frame rate while orbiting | 60 frames a second (the screen's limit) | Laptop below |
| Load, local network | 0.3 s | Laptop below |
| Load, 10 Mbps link, 40 ms delay | 4.7 s (4.5 MB sent after compression) | Headless Chromium, throttled |

Laptop: ThinkPad P14s Gen 2i, Intel i7-1165G7, 32 GB, Chrome on Windows 11. Which of its graphics chips Chrome used was not recorded. Without any graphics card (software rendering) the same spin gives about 2 frames a second.

The viewer has a **Measure frame rate** button, which spins the model for three seconds.

Quality adapts in one way: resolution drops while the camera moves and returns when it stops. The view is drawn only when something changes.

## Test

```
make test   # API and document service
make e2e    # every screen, clicked through in a real browser
```

See [docs/testing.md](docs/testing.md).

## Where this differs from the plan

| Planned | Built | Why |
| --- | --- | --- |
| Node 20 | Node 22 | Current long-term release |
| TanStack Query, Router and Table, react-hook-form | Meta's Astryx components, a small data hook, hash routes | The screens are small; fewer libraries to explain |
| Upload status by polling | Server-Sent Events | Live without asking every few seconds |
| Document service reads a shared volume and posts back | API sends the file and receives the result | The service needs no credentials or sign-in |
| Quality tier chosen at start, two levels of detail | One adaptive setting, one model per part | Feedback on the plan: one adaptive setting is enough. Levels of detail belong to the conversion pipeline in the design |
| `scripts/e2e.sh` and a CI workflow | `make e2e` (Playwright); no CI workflow | A browser test covers the screens too. CI was not added |
| Frame rate on integrated and discrete GPUs | One laptop measured | See the table above |

Also not built (design document only): scanned PDFs, award, languages, escalation, directory sign-in, PLM and ERP.

## AI tools used

Claude Code wrote most of the code, tests, sample workbooks, part models, documents and the design draft, in a step-by-step conversation in which requirements and choices were agreed first. Checks: type checking, API and document service tests, browser tests of every screen, automated security review of commits, and trying the running system by hand.

## Main libraries

API: Express, Mongoose, zod, jsonwebtoken, nodemailer, Handlebars, Vitest, supertest.
Document service: FastAPI, openpyxl, rapidfuzz, defusedxml, pytest.
Web: React, Vite, Astryx, lucide, three.js, React Three Fiber, drei, Playwright.

## Docs

Start at [docs/README.md](docs/README.md).
