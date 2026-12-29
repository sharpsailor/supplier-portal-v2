# Supplier portal

A portal where a vehicle maker's buyers and their suppliers run requests for quotation.
Work in progress: the backend API and the Python document service are built; the web app has sign-in, with its pages still to come.

One change from the plan: the API sends each workbook to the document service and receives the result,
instead of the service reading a shared volume and calling back. The service then needs no sign-in of its own.

## Run

```
docker compose up --build
curl http://127.0.0.1:4000/health
```

Then open the app at http://127.0.0.1:8080.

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
