# The logic in one page

Every rule in the system, where it lives and what proves it. Code is under `api/src`, tests under `api/test`.

## One request, start to end

```mermaid
flowchart TD
    R[Request] --> A{Valid token?}
    A -- no --> E401[401]
    A -- yes --> B{Role allowed on this route?}
    B -- no --> E403[403]
    B -- yes --> C{Input valid?}
    C -- no --> E400[400]
    C -- yes --> T[Start transaction]
    T --> D{Record exists and visible to this user?}
    D -- no --> E404[404]
    D -- yes --> F{Business rule allows it?}
    F -- no --> E409[409 or 403, nothing saved]
    F -- yes --> S[Save the change and its audit entry]
    S --> OK[Commit and answer]
```

Read-only requests skip the transaction.

## The whole journey

```mermaid
flowchart LR
    C[Supplier approved] --> L[Buyer builds bid list] --> M[Manager approves] --> S[Buyer sends] --> Q[Suppliers quote and revise] --> D[Deadline closes]
```

## Rules

| Rule | Where | Test |
| --- | --- | --- |
| The server decides the role from the user record | `auth.ts` | `auth.test.ts` |
| Each route lists which roles may call it | `app.ts` | `auth.test.ts`, `rfq.test.ts` |
| Supplier moves follow one table | `supplier_state.ts` | `supplier_state.test.ts` |
| Only the manager changes a supplier's state | `app.ts` | `supplier_state.test.ts` |
| Only approved or active suppliers on a bid list | `rfq_routes.ts` `require_eligible` | `rfq.test.ts` |
| RFQ steps happen in order | `rfq_routes.ts` `actions` | `rfq.test.ts` |
| A changed bid list must be approved again | `rfq_routes.ts` `set_bid_list` | `rfq.test.ts` |
| A supplier sees only sent RFQs they are invited to | `rfq_routes.ts` `visible_to` | `rfq.test.ts` |
| A supplier sees only their company's quotes | `rfq_routes.ts` `list_quotes` | `rfq.test.ts` |
| No quote after the deadline | `rfq_routes.ts` `submit_quote` | `rfq.test.ts` |
| A blocked supplier cannot quote or revise | `rfq_routes.ts` `submit_quote` | `rfq.test.ts` |
| A revision is a new version | `models.ts` unique index | `rfq.test.ts` |
| Change and audit entry are saved together | `audit.ts` in a transaction | `supplier_state.test.ts` |

## Not built yet

| Rule | Step |
| --- | --- |
| Files and comments isolated per supplier | 5 |
| Reminder, closing at the deadline, simulated clock | 6 |
| Manager reads and verifies the audit log | 7 |
| Workbook checks and buyer corrections | C2 |

## Assumptions to state in the design review

- A blocked supplier cannot be unblocked.
- The manager may set approved to active by hand until awards are built.
- A user of a blocked company can still sign in.
- A rejected bid list returns to draft.
