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
      actor_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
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

export const Rfq = model(
  "Rfq",
  new Schema({
    number: { type: String, required: true, unique: true },
    part_id: { type: Schema.Types.ObjectId, ref: "Part", required: true },
    currency: { type: String, required: true },
    status: { type: String, enum: rfq_states, required: true },
    // set when the RFQ is sent
    deadline_at: Date,
    created_by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // the bid list
    invitations: [{ _id: false, company_id: { type: Schema.Types.ObjectId, ref: "Company", required: true } }],
  }),
);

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
