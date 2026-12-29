# Web app

React, TypeScript and Vite, with [Astryx](https://github.com/meta/astryx) (Meta's React design system, MIT, beta) for components.
Served by nginx on http://127.0.0.1:8080; `/api` is passed to the API.

## Sign-in

```mermaid
sequenceDiagram
    actor U as User
    participant W as Web app
    participant A as API
    U->>W: user type, email, password
    W->>A: POST /api/auth/login
    A-->>W: token and user, or one refusal message
    W->>W: keep the token for this tab only
    W-->>U: screens for that role
```

The role decides which screens are shown; the API still checks it on every call.
The token is kept per tab, so a buyer and a supplier can be signed in side by side.

## RFQ screens

| Page | Address | Buyer | Manager |
| --- | --- | --- | --- |
| List | `#/rfqs` | New RFQ, send an approved one | Waiting ones first |
| New | `#/rfqs/new` | Part, currency, suppliers | No |
| One RFQ | `#/rfqs/<id>` | Submit, send, change the bid list | Approve, reject |

Pages refresh every 5 seconds, so another person's step appears without a reload.
Candidate and blocked suppliers are shown but cannot be ticked; the API refuses them too.

Built so far: sign-in and the RFQ screens. Code: `web/src`.
