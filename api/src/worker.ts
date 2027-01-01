import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import mongoose, { type QueryFilter } from "mongoose";
import { write_audit } from "./audit";
import { doc_service, NotReached, Unreadable, type DocService } from "./doc_service";
import { queue_mail } from "./mail_service";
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

/** The last attempt failed: the job is marked failed and the manager is told. */
async function give_up(job: InstanceType<typeof Job>) {
  const file = await StoredFile.findById(job.payload.file_id);
  // queued first: a stop in between leaves the job to be recovered, and the key stops a second mail
  if (file) await queue_mail(`upload_failed:${job._id}:${job.run_at.getTime()}`, { kind: "upload_failed", rfq_id: file.rfq_id, file_id: file._id });
  job.set({ status: "failed", error: "The file could not be processed" });
  await job.save();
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
      } else if (error instanceof NotReached) {
        // it went down before getting the file: give the attempt back
        service_up = false;
        job.set({ status: "pending", attempts: job.attempts - 1, run_at: new Date(Date.now() + 5_000) });
      } else if (job.attempts >= max_attempts) {
        // includes a file that crashes or stalls the service every time
        await give_up(job);
        continue;
      } else {
        job.set({ status: "pending", run_at: new Date(Date.now() + job.attempts * 30_000) });
      }
      await job.save();
    }
  }
}

/** Work cut off by a restart is picked up again, unless it has used up its attempts. */
export async function recover_interrupted() {
  const cut_off: QueryFilter<any> = { type: "extract_workbook", status: "processing" };
  for (const job of await Job.find({ ...cut_off, attempts: { $gte: max_attempts } })) await give_up(job);
  await Job.updateMany(cut_off, { status: "pending" });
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
  recover_interrupted().then(round, round);
}
