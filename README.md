# Supplier portal

A portal where a vehicle maker's buyers and their suppliers run requests for quotation.
Work in progress: the backend API is being built; the document service and web app are not there yet.

## Run

```
docker compose up --build
curl http://127.0.0.1:4000/health
```

With Make: `make dev` (or `make up` for the background), `make dev-down`, `make logs`, `make db-shell-dev`.
Run `make` on its own to list every command.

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
