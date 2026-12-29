import { Setting } from "./models";

// A simulated clock: real time plus an offset kept in the database, so deadlines can be tested without waiting.
// ponytail: the offset is cached in this process; reread it on each use if the API is ever run twice
let offset_ms = 0;

export const now = () => new Date(Date.now() + offset_ms);

export async function load_clock() {
  offset_ms = (await Setting.findOne({ key: "clock" }))?.value ?? 0;
}

/** Forward only. */
export async function advance_clock(hours: number) {
  const setting = await Setting.findOneAndUpdate(
    { key: "clock" },
    { $inc: { value: hours * 3_600_000 } },
    { upsert: true, returnDocument: "after" },
  );
  offset_ms = setting!.value ?? 0;
}
