# Supplier portal

A portal where a vehicle maker's buyers and their suppliers run requests for quotation.
Work in progress: the backend API and the Python document service are built; the web app has sign-in, the RFQ screens for buyer and manager, and the supplier's invitations, upload and quoting.

One change from the plan: the API sends each workbook to the document service and receives the result,
instead of the service reading a shared volume and calling back. The service then needs no sign-in of its own.

## Run

```
docker compose up --build
curl http://127.0.0.1:4000/health
```

Then open the app at http://127.0.0.1:8080.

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

Signing in is not counted. Inviting only some suppliers takes one click for each instead of click 2.

## Confirming a quote: 3 clicks

Supplier, from "My invitations": open the RFQ, click the price field, Submit quote.
Attaching a workbook on the same page adds one click and the file choice.

With Make: `make dev` (or `make up` for the background), `make dev-down`, `make logs`, `make db-shell-dev`.
Run `make` on its own to list every command.

Mail sent by the system is shown at http://127.0.0.1:8025 (nothing leaves your machine).
To test deadlines without waiting, see [docs/deadlines.md](docs/deadlines.md).

## Demo users (password `demo1234`)

| User | Role |
| --- | --- |
| buyer@maker.example.com | buyer |
| manager@maker.example.com | manager |
| priya@acme.example.com, ravi@acme.example.com | supplier, Acme Brakes (approved) |
| sales@bolt.example.com | supplier, Bolt Co (active) |
| sales@cedar.example.com | supplier, Cedar Castings (candidate) |
| sales@delta.example.com | supplier, Delta Plastics (blocked) |

## Test

```
make test
```

## Docs

Start at [docs/README.md](docs/README.md).
