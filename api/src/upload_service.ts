import { mkdir, unlink, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import mongoose, { isValidObjectId, Types } from "mongoose";
import { find_rfq, own_records, require_can_submit } from "./access";
import { write_audit } from "./audit";
import { now } from "./clock";
import { HttpError } from "./http_error";
import { Job, StoredFile } from "./models";
import { document_service_is_up } from "./worker";

// Everything about an uploaded workbook: saving it, queuing its processing and reporting its status.

type Viewer = { _id: Types.ObjectId; role: string; company_id?: Types.ObjectId | null };

const file_dir = () => resolve(process.env.FILE_DIR ?? "/data/files");
const job_key = (file_id: unknown) => `extract:${file_id}`;

/** What the screen shows: a waiting job reads as "received". */
function upload_view(file: any, job?: { status: string; error?: string | null }) {
  const { _id, company_id, original_name, uploaded_by, uploaded_at } = file;
  const status = !job || job.status === "pending" ? "received" : job.status;
  return {
    _id, company_id, original_name, uploaded_by, uploaded_at, status,
    // the file is safe; only its processing is waiting
    ...(status === "received" && !document_service_is_up() && { delayed: true }),
    ...(status === "failed" && { error: job?.error }),
  };
}

export async function save_upload(rfq_id: string, user: Viewer, name: string, body: unknown) {
  // the supplier chooses this name and it is shown and mailed: one line, no hidden characters,
  // and cut from the front so the extension stays
  const original_name = basename(name).replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ").slice(-150);
  // an .xlsx file is a zip, so it starts with "PK"
  if (!original_name.toLowerCase().endsWith(".xlsx") || !Buffer.isBuffer(body) || body.subarray(0, 2).toString() !== "PK") {
    throw new HttpError(400, "Send an .xlsx file as application/octet-stream, with ?name=file.xlsx");
  }
  const rfq = await find_rfq(rfq_id, user);
  await require_can_submit(rfq, user);

  const id = new Types.ObjectId();
  // built from ids the server knows, one folder per company; the name given is only a label
  const path = join(String(user.company_id), `${id}.xlsx`);
  await mkdir(join(file_dir(), String(user.company_id)), { recursive: true });
  await writeFile(join(file_dir(), path), body);
  const record = { _id: id, company_id: user.company_id!, rfq_id: rfq._id, path, original_name, uploaded_by: user._id, uploaded_at: now() };
  try {
    // file record, job and audit entry are saved together: a saved file is never left unqueued
    await mongoose.connection.transaction(async (session) => {
      await StoredFile.create([record], { session });
      await Job.create(
        [{ type: "extract_workbook", key: job_key(id), payload: { file_id: id }, status: "pending", run_at: now() }],
        { session },
      );
      await write_audit(session, { actor_id: user._id, action: "file_uploaded", entity: "file", entity_id: id, from: "none", to: "received" });
    });
  } catch (error) {
    await unlink(join(file_dir(), path));
    throw error;
  }
  return upload_view(record);
}

/** The uploads this user may see on an RFQ, with their status. */
export async function list_uploads(rfq_id: string, user: Viewer) {
  const rfq = await find_rfq(rfq_id, user);
  const files = await StoredFile.find({ rfq_id: rfq._id, ...own_records(user) }).sort({ uploaded_at: 1 });
  const jobs = await Job.find({ key: { $in: files.map((file) => job_key(file._id)) } });
  const by_key = new Map(jobs.map((job) => [job.key, job]));
  return files.map((file) => upload_view(file, by_key.get(job_key(file._id))));
}

/** Where a file is on disk, only for someone allowed to read it. */
export async function file_for_download(id: string, user: Viewer) {
  const file = isValidObjectId(id) ? await StoredFile.findOne({ _id: id, ...own_records(user) }) : null;
  if (!file) throw new HttpError(404, "File not found");
  return { path: join(file_dir(), file.path), name: file.original_name };
}
