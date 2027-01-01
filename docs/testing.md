# Testing

| Command | What it checks |
| --- | --- |
| `make test` | API tests (state machine, bid list, isolation, deadlines, audit, extraction) and the document service tests on the three samples |
| `make e2e` | Every screen clicked through in a real browser, on a fresh copy of the system |

First `make e2e` only: `cd e2e && npm ci && npx playwright install chromium`.

The browser tests run on ports 18080, 14000, 37018 and 18025 and delete that copy afterwards, so your own data is not touched.
