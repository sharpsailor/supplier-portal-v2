# Sign-in and roles

## Flow

```mermaid
sequenceDiagram
    actor U as User
    participant A as API
    participant DB as MongoDB
    U->>A: POST /auth/login (email, password, role)
    A->>DB: find user by email
    A->>A: check password, then role against the record
    A-->>U: token (8 hours), or 401
    U->>A: GET /suppliers with the token
    A->>A: verify token
    A->>DB: load user (role, company_id)
    A-->>U: 200, or 401 (no sign-in), 403 (wrong role)
```

## Routes

| Route | Who |
| --- | --- |
| `GET /health` | Anyone |
| `POST /auth/login` | Anyone |
| `GET /me` | Any signed-in user |
| `GET /suppliers` | Buyer, manager |

## Try it

```
curl -X POST http://127.0.0.1:4000/auth/login -H 'content-type: application/json' \
  -d '{"email":"priya@acme.example.com","password":"demo1234","role":"supplier"}'
```

## Decisions

- The token holds only the user id. Role and company come from the database on each request.
- Every failed sign-in gives the same message.
- No `JWT_SECRET` set: a random one is made, so a restart signs everyone out.
- A user of a blocked company can still sign in (assumed). The company cannot be invited.
- Not done: rate limit on sign-in.

## Tests

`make test` (`api/test/auth.test.ts`).
