import type { RequestHandler } from "express";
import mongoose, { isValidObjectId } from "mongoose";
import { z } from "zod";
import { write_audit } from "./audit";
import { Company, supplier_states } from "./models";
import { move_error } from "./supplier_state";

const status_body = z.object({ status: z.enum(supplier_states) });

// the only place a supplier's status changes
export const change_status: RequestHandler = async (req, res) => {
  const body = status_body.safeParse(req.body);
  if (!body.success) {
    return void res.status(400).json({ error: `status must be one of: ${supplier_states.join(", ")}` });
  }
  const to = body.data.status;
  const id = String(req.params.id);
  let result = { code: 404, body: { error: "Supplier not found" } as object };

  if (isValidObjectId(id)) {
    // read, check, change and audit together; MongoDB retries if two requests collide
    await mongoose.connection.transaction(async (session) => {
      const company = await Company.findById(id).session(session);
      if (!company) return;
      const from = company.status;
      const error = move_error(from, to);
      if (error) {
        result = { code: 409, body: { error } };
        return;
      }
      company.status = to;
      await company.save({ session });
      await write_audit(session, {
        actor_id: res.locals.user._id,
        action: "supplier_status_changed",
        entity: "company",
        entity_id: company._id,
        from,
        to,
      });
      result = { code: 200, body: { _id: company.id, name: company.name, status: to } };
    });
  }
  res.status(result.code).json(result.body);
};
