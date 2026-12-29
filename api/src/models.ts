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
