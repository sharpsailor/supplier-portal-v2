# Backend setup: skeleton, MongoDB, seed users

Status: done. No login yet (step 2).

## Run

```
docker compose up --build
curl http://127.0.0.1:4000/health
```

## Startup flow

```mermaid
sequenceDiagram
    participant C as docker compose
    participant M as MongoDB
    participant A as API
    C->>M: start with replica set rs0
    C->>M: health check creates the set on first run
    M-->>C: healthy (primary)
    C->>A: start
    A->>M: connect and build unique indexes
    A->>M: seed (insert only if missing)
    A->>A: listen on 4000
```

## Files

| File | Job |
| --- | --- |
| `docker-compose.yml` | MongoDB and API |
| `api/src/models.ts` | Company, User, Part |
| `api/src/password.ts` | Password hashing with Node's scrypt |
| `api/src/seed.ts` | Demo data |
| `api/src/index.ts` | Connect, seed, health route |

## Seeded data

| Company | State | Users |
| --- | --- | --- |
| Acme Brakes | approved | priya@acme.example.com, ravi@acme.example.com |
| Bolt Co | active | sales@bolt.example.com |
| Cedar Castings | candidate | sales@cedar.example.com |
| Delta Plastics | blocked | sales@delta.example.com |

Staff: buyer@maker.example.com, manager@maker.example.com. One part: PART-001.
Password for all: `SEED_PASSWORD`, default `demo1234` (local demo only).

## Why

- Replica set: needed to write a change and its audit entry in one transaction.
- MongoDB is published on 127.0.0.1:27018 only, for viewing data. In the app, only the API talks to it.
- View: MongoDB Compass with `mongodb://127.0.0.1:27018/supplier_portal?directConnection=true`.
- Seeding never overwrites, so a restart keeps your changes.

## Checked

- Stack starts healthy, `/health` returns 200.
- 4 companies, 7 users, 1 part. Same counts after an API restart.
- A transaction can be rolled back.
