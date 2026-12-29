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
