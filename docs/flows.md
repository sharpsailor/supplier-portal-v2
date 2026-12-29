# Flows

Status: agreed direction, except items marked proposed or assumed. No code yet.

## Supplier company states

```mermaid
stateDiagram-v2
    [*] --> candidate
    candidate --> approved : manager approves
    approved --> active : wins award (or manager sets, assumed)
    candidate --> blocked : manager blocks
    approved --> blocked : manager blocks
    active --> blocked : manager blocks
```

Any other move is rejected with a clear error. No unblock (assumed).

## RFQ life cycle

```mermaid
stateDiagram-v2
    [*] --> draft : buyer creates
    draft --> awaiting_approval : buyer submits bid list
    awaiting_approval --> approved : manager approves
    awaiting_approval --> draft : manager rejects (assumed)
    approved --> open : buyer sends
    approved --> draft : bid list changed
    open --> closed : deadline passes
    closed --> [*]
```

## Send an RFQ and quote

```mermaid
sequenceDiagram
    actor B as Buyer
    actor M as Manager
    actor S as Supplier user
    participant API
    participant DB as MongoDB
    B->>API: create RFQ with bid list
    API->>API: only approved or active companies
    API->>DB: save RFQ and audit entry (one transaction)
    B->>API: submit for approval
    M->>API: approve
    API->>DB: status and audit entry
    B->>API: send
    API->>DB: status open, audit entry, mail jobs
    S->>API: submit or revise quote
    API->>API: check invitation and deadline
    API->>DB: new quote version and audit entry
```

## Supplier isolation on every request

```mermaid
flowchart TD
    A[Request] --> B{Signed in?}
    B -- no --> E401[401]
    B -- yes --> C{Role allowed?}
    C -- no --> E403[403]
    C -- yes --> D{Supplier?}
    D -- no --> OK[Run query]
    D -- yes --> F[Add company_id from the user record to the query]
    F --> G{Record found?}
    G -- no --> E404[404]
    G -- yes --> R[Return it]
```

## Deadline, clock and mail

```mermaid
flowchart TD
    T[Scheduler every minute, using now = real time + offset] --> A{Under 24h left and no reminder?}
    A -- yes --> J[Save mail job per company that has not quoted]
    T --> C{Deadline passed and RFQ open?}
    C -- yes --> X[Close RFQ and write audit entry]
    J --> W[Mail sender, retries on failure]
    W --> P[Mailpit]
```

The quote submit request also checks the deadline itself.

## Audit hash chain

```mermaid
flowchart LR
    E1[entry 1<br/>hash_1] --> E2[entry 2<br/>hash of data_2 + hash_1] --> E3[entry 3<br/>hash of data_3 + hash_2]
```
