import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import mongoose from "mongoose";
import { write_audit } from "./audit";
import { doc_service, Unreadable, type DocService } from "./doc_service";
import { Job, Part, Rfq, StoredFile } from "./models";

// Sends waiting uploads to the document service.

const max_attempts = 3;
let service_up = true;

/** Used to tell a supplier that a waiting file is delayed rather than lost. */
export const document_service_is_up = () => service_up;

async function process_one(file_id: unknown, service: DocService) {
  const file = await StoredFile.findById(file_id);
  const rfq = file && (await Rfq.findById(file.rfq_id));
  const part = rfq && (await Part.findById(rfq.part_id));
  if (!file || !rfq || !part) throw new Unreadable("The file or its RFQ no longer exists");

  const content = await readFile(join(resolve(process.env.FILE_DIR ?? "/data/files"), file.path));
  return { file, result: await service.extract(content, rfq.currency, part.part_number) };
}

export async function process_uploads(service: DocService = doc_service) {
  // while the service is down nothing is claimed, so an outage uses up no attempts
  service_up = await service.healthy();
  while (service_up) {
    // claimed in one step, so a file is never processed twice at once
    const job = await Job.findOneAndUpdate(
      { type: "extract_workbook", status: "pending", run_at: { $lte: new Date() } },
      { status: "processing", $inc: { attempts: 1 } },
      { returnDocument: "after", sort: { run_at: 1 } },
    );
    if (!job) return;
    try {
      const { file, result } = await process_one(job.payload.file_id, service);
      // results and "done" are saved together
      await mongoose.connection.transaction(async (session) => {
        await StoredFile.updateOne({ _id: file._id }, { lines: result.lines }, { session });
        await Job.updateOne({ _id: job._id }, { status: "done", error: null }, { session });
        await write_audit(session, { actor_id: null, action: "file_processed", entity: "file", entity_id: file._id, from: "received", to: "done" });
      });
    } catch (error) {
      console.error(`${job.key} failed (attempt ${job.attempts}):`, (error as Error).message);
      if (error instanceof Unreadable) {
        job.set({ status: "failed", error: error.message });
      } else if (!(await service.healthy())) {
        // it went down mid-way: give the attempt back
        service_up = false;
        job.set({ status: "pending", attempts: job.attempts - 1 });
      } else if (job.attempts >= max_attempts) {
        job.set({ status: "failed", error: "The file could not be processed" });
      } else {
        job.set({ status: "pending", run_at: new Date(Date.now() + job.attempts * 30_000) });
      }
      await job.save();
    }
  }
}

export function start_worker(every_ms = 3000) {
  const round = async () => {
    try {
      await process_uploads();
    } catch (error) {
      console.error("worker:", error);
    }
    setTimeout(round, every_ms);
  };
  // work cut off by a restart is picked up again
  Job.updateMany({ type: "extract_workbook", status: "processing" }, { status: "pending" }).then(round, round);
}
