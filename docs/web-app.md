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

Built so far: sign-in and the frame for each role. Code: `web/src`.
