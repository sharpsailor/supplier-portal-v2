# RFQ flow and quotes

## Life cycle

```mermaid
stateDiagram-v2
    [*] --> draft : buyer creates
    draft --> awaiting_approval : buyer submits
    awaiting_approval --> approved : manager approves
    awaiting_approval --> draft : manager rejects
    approved --> draft : buyer changes the bid list
    approved --> open : buyer sends (deadline = 21 days)
    open --> closed : deadline passes (step 6)
```

## Routes

| Route | Who |
| --- | --- |
| `GET /parts` | Buyer, manager |
| `GET /rfqs`, `GET /rfqs/:id` | All. A supplier sees only sent RFQs they are invited to, without the bid list |
| `POST /rfqs` `{part_id, currency, company_ids}` | Buyer |
| `PUT /rfqs/:id/bid-list` `{company_ids}` | Buyer |
| `POST /rfqs/:id/submit`, `/send` | Buyer |
| `POST /rfqs/:id/approve`, `/reject` | Manager |
| `GET /rfqs/:id/quotes` | All. A supplier sees only their company's |
| `POST /rfqs/:id/quotes` `{total_unit_price}` | Supplier |

## Submitting a quote

```mermaid
flowchart TD
    Q[Supplier submits] --> A{Invited and RFQ sent?}
    A -- no --> E404[404]
    A -- yes --> B{Open and before the deadline?}
    B -- no --> E409[409]
    B -- yes --> C{Company still approved or active?}
    C -- no --> E403[403]
    C -- yes --> V[Save next version and audit entry, one transaction]
```

## Rules

- Only approved or active suppliers can be on a bid list. Checked on create, edit, submit, approve and send.
- Blocked while invited: no new quote or revision, earlier quotes stay, the buyer sees the company as blocked.
- A revision adds a version. Nothing is overwritten.
- The currency belongs to the RFQ.

## Not yet

- The quote holds only the total unit price. The cost breakdown comes with the workbook upload (C2).
- Closing and reminders come in step 6.

Code: `api/src/rfq_routes.ts`. Tests: `api/test/rfq.test.ts`.
