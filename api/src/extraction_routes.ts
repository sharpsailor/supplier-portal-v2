import type { RequestHandler } from "express";
import mongoose, { isValidObjectId } from "mongoose";
import { z } from "zod";
import { write_audit } from "./audit";
import { now } from "./clock";
import { HttpError } from "./http_error";
import { parse } from "./input";
import { Company, Job, Rfq, StoredFile } from "./models";

const numbers = ["material", "process", "overhead", "tooling", "logistics", "margin", "total_unit_price"] as const;
const amount = z.number().nonnegative().finite();
const correction = z.discriminatedUnion("field", [
  z.object({ line: z.number().int().min(0), field: z.enum(numbers), value: amount }),
  z.object({ line: z.number().int().min(0), field: z.literal("currency"), value: z.string().regex(/^[A-Z]{3}$/) }),
  z.object({ line: z.number().int().min(0), field: z.literal("part_number"), value: z.string().min(1).max(100) }),
]);

async function find_file(id: string, session?: mongoose.ClientSession) {
  const file = isValidObjectId(id) ? await StoredFile.findById(id).session(session ?? null) : null;
  if (!file) throw new HttpError(404, "File not found");
  return file;
}

// staff only: what was read from a workbook, with any corrections
export const get_extraction: RequestHandler = async (req, res) => {
  const file = await find_file(String(req.params.id));
  res.json({ file_id: file._id, company_id: file.company_id, original_name: file.original_name, lines: file.lines ?? [] });
};

// the buyer's figure is stored beside what was read, which is never changed
export const correct_field: RequestHandler = async (req, res) => {
  const { line, field, value } = parse(correction, req.body);
  const user = res.locals.user;
  await mongoose.connection.transaction(async (session) => {
    const file = await find_file(String(req.params.id), session);
    const cell = (file.lines as any)?.[line]?.[field];
    if (!cell) throw new HttpError(404, "There is no such row, or the file is not processed yet");
    const previous = cell.correction?.value ?? cell.value ?? "empty";
    await StoredFile.updateOne(
      { _id: file._id },
      { $set: { [`lines.${line}.${field}.correction`]: { value, by: user._id, at: now() } } },
      { session },
    );
    await write_audit(session, {
      actor_id: user._id,
      action: "field_corrected",
      entity: "file",
      entity_id: file._id,
      from: `row ${line + 1} ${field}: ${previous}`,
      to: String(value),
    });
  });
  res.json({ lines: (await find_file(String(req.params.id))).lines });
};

export const list_failed_jobs: RequestHandler = async (_req, res) => {
  const jobs = await Job.find({ type: "extract_workbook", status: "failed" });
  const files = await StoredFile.find({ _id: { $in: jobs.map((job) => job.payload.file_id) } });
  const companies = await Company.find({ _id: { $in: files.map((f) => f.company_id) } });
  const rfqs = await Rfq.find({ _id: { $in: files.map((f) => f.rfq_id) } });
  res.json(
    jobs.map((job) => {
      const file = files.find((f) => String(f._id) === String(job.payload.file_id));
      return {
        _id: job._id,
        file: file?.original_name,
        company: companies.find((c) => String(c._id) === String(file?.company_id))?.name,
        rfq: rfqs.find((r) => String(r._id) === String(file?.rfq_id))?.number,
        attempts: job.attempts,
        error: job.error,
      };
    }),
  );
};

export const retry_job: RequestHandler = async (req, res) => {
  const id = String(req.params.id);
  const job = isValidObjectId(id)
    ? await Job.findOneAndUpdate(
        { _id: id, type: "extract_workbook", status: "failed" },
        { status: "pending", attempts: 0, run_at: new Date(), error: null },
      )
    : null;
  if (!job) throw new HttpError(404, "No failed job with that id");
  res.json({ status: "pending" });
};
