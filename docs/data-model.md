# Data model

Status: approved. Company, User and Part are built (step 1).

## Diagram

```mermaid
erDiagram
    companies ||--o{ users : has
    parts ||--o{ rfqs : "quoted in"
    rfqs ||--o{ quotes : receives
    companies ||--o{ quotes : submits
    companies ||--o{ files : owns
    rfqs ||--o{ files : holds
    rfqs ||--o{ comments : has
    companies ||--o{ comments : "thread of"
    users ||--o{ audit_log : performs

    companies {
        ObjectId _id
        string name
        string status "candidate, approved, active, blocked"
    }
    users {
        ObjectId _id
        string email UK
        string password_hash
        string name
        string role "buyer, manager, supplier"
        ObjectId company_id FK "suppliers only"
    }
    parts {
        ObjectId _id
        string part_number
        string name
        string model_file
    }
    rfqs {
        ObjectId _id
        string number
        ObjectId part_id FK
        string currency
        string status
        date deadline_at
        ObjectId created_by FK
        array invitations "bid list of company_id"
    }
    quotes {
        ObjectId _id
        ObjectId rfq_id FK
        ObjectId company_id FK
        int version
        array lines
        ObjectId file_id FK "optional"
        ObjectId submitted_by FK
        date submitted_at
    }
    files {
        ObjectId _id
        ObjectId company_id FK
        ObjectId rfq_id FK
        string path
        string original_name
        ObjectId uploaded_by FK
        date uploaded_at
    }
    comments {
        ObjectId _id
        ObjectId rfq_id FK
        ObjectId part_id FK
        ObjectId company_id FK
        string node_name
        array position "local to the part"
        string text
        ObjectId author_id FK
        date created_at
    }
    jobs {
        ObjectId _id
        string type
        string key UK
        object payload
        string status
        int attempts
        date run_at
    }
    audit_log {
        ObjectId _id
        int seq UK
        ObjectId actor_id FK
        string action
        string entity
        ObjectId entity_id
        string from
        string to
        date at
        string prev_hash
        string hash
    }
```

A small `settings` record holds the simulated clock offset.

## Choices

| Choice | Why |
| --- | --- |
| Bid list embedded in the RFQ | Small (3 to 8 suppliers) and always read with it |
| One record per quote version | A revision only adds, nothing is overwritten |
| `company_id` on quotes, files, comments | One filter gives supplier isolation |
| One `jobs` collection | No separate queue server |

## Unique indexes

- `users.email`
- `quotes (rfq_id, company_id, version)`
- `jobs.key`
- `audit_log.seq`

## Later

Extracted fields and buyer corrections are added with the document service (C2).
