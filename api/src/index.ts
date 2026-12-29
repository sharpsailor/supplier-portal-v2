import mongoose from "mongoose";
import { app } from "./app";
import { load_clock } from "./clock";
import { start_scheduler } from "./scheduler";
import { start_worker } from "./worker";
import { AuditLog, Comment, Company, Job, Part, Quote, Rfq, Setting, StoredFile, User } from "./models";
import { seed } from "./seed";

async function main() {
  const { MONGO_URL, SEED_PASSWORD, PORT = "4000" } = process.env;
  if (!MONGO_URL || !SEED_PASSWORD) throw new Error("MONGO_URL and SEED_PASSWORD are required");

  await mongoose.connect(MONGO_URL);
  // unique indexes must exist before seeding
  await Promise.all([Company.init(), User.init(), Part.init(), AuditLog.init(), Rfq.init(), Quote.init(), StoredFile.init(), Comment.init(), Job.init(), Setting.init()]);
  await seed(SEED_PASSWORD);
  await load_clock();
  start_scheduler();
  start_worker();

  app.listen(Number(PORT), () => console.log(`api listening on ${PORT}`));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
