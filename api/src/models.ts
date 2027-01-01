import { Schema, model } from "mongoose";

// Only the collections step 1 needs. The rest arrive with the step that uses them.
export const supplier_states = ["candidate", "approved", "active", "blocked"] as const;
export const roles = ["buyer", "manager", "supplier"] as const;

export const Company = model(
  "Company",
  new Schema({
    name: { type: String, required: true, unique: true },
    status: { type: String, enum: supplier_states, required: true },
  }),
);

export const User = model(
  "User",
  new Schema({
    email: { type: String, required: true, unique: true },
    password_hash: { type: String, required: true },
    name: { type: String, required: true },
    role: { type: String, enum: roles, required: true },
    // set for suppliers only
    company_id: {
      type: Schema.Types.ObjectId,
      ref: "Company",
      required: function (this: { role: string }) {
        return this.role === "supplier";
      },
    },
  }),
);

export const Part = model(
  "Part",
  new Schema({
    part_number: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    model_file: { type: String, required: true },
  }),
);

// append only: the app has no code that updates or deletes an entry
export const AuditLog = model(
  "AuditLog",
  new Schema(
    {
      seq: { type: Number, required: true, unique: true },
      // empty when the system did it, such as closing at a deadline
      actor_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
      action: { type: String, required: true },
      entity: { type: String, required: true },
      entity_id: { type: Schema.Types.ObjectId, required: true },
      from: { type: String, required: true },
      to: { type: String, required: true },
      at: { type: Date, required: true },
      // empty for the first entry
      prev_hash: { type: String, default: "" },
      hash: { type: String, required: true },
    },
    { collection: "audit_log", versionKey: false },
  ),
);

export const rfq_states = ["draft", "awaiting_approval", "approved", "open", "closed"] as const;

const rfq_schema = new Schema({
    number: { type: String, required: true, unique: true },
    part_id: { type: Schema.Types.ObjectId, ref: "Part", required: true },
    currency: { type: String, required: true },
    status: { type: String, enum: rfq_states, required: true },
    // set when the RFQ is sent
    deadline_at: Date,
    created_by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // the bid list
    invitations: [{ _id: false, company_id: { type: Schema.Types.ObjectId, ref: "Company", required: true } }],
  });
// the scheduler looks for open RFQs by deadline
rfq_schema.index({ status: 1, deadline_at: 1 });
export const Rfq = model("Rfq", rfq_schema);

// one record per version: a revision adds, nothing is overwritten
const quote_schema = new Schema({
  rfq_id: { type: Schema.Types.ObjectId, ref: "Rfq", required: true },
  company_id: { type: Schema.Types.ObjectId, ref: "Company", required: true },
  version: { type: Number, required: true },
  lines: [{ _id: false, part_id: { type: Schema.Types.ObjectId, ref: "Part" }, total_unit_price: Number }],
  submitted_by: { type: Schema.Types.ObjectId, ref: "User", required: true },
  submitted_at: { type: Date, required: true },
});
quote_schema.index({ rfq_id: 1, company_id: 1, version: 1 }, { unique: true });
export const Quote = model("Quote", quote_schema);

// the file itself is on disk; this record says who owns it
export const StoredFile = model(
  "File",
  new Schema({
    company_id: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    rfq_id: { type: Schema.Types.ObjectId, ref: "Rfq", required: true },
    path: { type: String, required: true },
    original_name: { type: String, required: true },
    uploaded_by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    uploaded_at: { type: Date, required: true },
    // rows read from the workbook: each field has value, confidence, reasons and, later, a correction
    lines: { type: Schema.Types.Mixed },
  }),
);

// company_id is whose thread it is, not who wrote it: the buyer writes into a supplier's thread
export const Comment = model(
  "Comment",
  new Schema({
    rfq_id: { type: Schema.Types.ObjectId, ref: "Rfq", required: true },
    part_id: { type: Schema.Types.ObjectId, ref: "Part", required: true },
    company_id: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    node_name: { type: String, required: true },
    position: { type: [Number], required: true },
    text: { type: String, required: true },
    author_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    created_at: { type: Date, required: true },
    edited_at: Date,
    // hidden, not erased: the audit log says who removed it
    deleted_at: Date,
  }),
);

export const job_states = ["pending", "processing", "done", "failed"] as const;

// work waiting to be done; the key stops the same work being queued twice
export const Job = model(
  "Job",
  new Schema({
    type: { type: String, required: true },
    key: { type: String, required: true, unique: true },
    payload: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: job_states, required: true },
    attempts: { type: Number, default: 0 },
    // why a job failed, in words a user can read
    error: String,
    run_at: { type: Date, required: true },
  }),
);

export const Setting = model("Setting", new Schema({ key: { type: String, required: true, unique: true }, value: Number }));
