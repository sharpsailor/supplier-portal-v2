# Deadlines, simulated clock and email

## The background loop (every 10 seconds, in the API)

```mermaid
flowchart TD
    L[Loop] --> C[Reload the clock offset]
    C --> R{Open RFQ with under 24h left?}
    R -- yes --> J[Queue a reminder per company without a quote, once]
    C --> D{Open RFQ past its deadline?}
    D -- yes --> X[Close it and write an audit entry, one transaction]
    C --> M[Send due mail jobs]
    M --> OK{Sent?}
    OK -- yes --> Done[done]
    OK -- no --> Retry[retry later, failed after 10 attempts]
```

## Mail

| Mail | To | Queued when |
| --- | --- | --- |
| Bid list needs approval | Managers | Buyer submits |
| Request for quotation | Each invited company, one mail each | Buyer sends |
| Upload failed | Managers | A workbook fails its third attempt |
| Less than 24 hours left | Invited companies with no quote | By the loop |

The service is `mail_service.ts`; each design is an HTML file in `api/email_templates` with `{{placeholders}}`, filled by `mail_templates.ts`.

Jobs are saved in the same transaction as the change. At send time the mail is dropped if it no longer applies (quoted already, blocked, closed). A mail can be sent twice if the API stops between sending and saving.

In development all mail lands in Mailpit: http://127.0.0.1:8025

To send real mail, copy `.env.example` to `.env`, fill it in and run `make up`. Delete `.env` to go back to Mailpit.

## Testing a deadline without waiting

The time is real time plus an offset kept in the database. Sign in as the manager, then:

```
curl -X POST http://127.0.0.1:4000/clock/advance -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"hours":480}'
```

`GET /clock` shows the current time. The clock only moves forward; `make clean` resets it.
The route exists only when `CLOCK_CONTROLS=true`. Sign-in expiry and mail retries use real time.

## Notes

- A quote is checked against the deadline on every request, not only by the loop.
- If the clock jumps straight past a deadline, no reminder is sent.

Code: `clock.ts`, `scheduler.ts`, `mail_service.ts`. Tests: `api/test/deadline.test.ts`.
