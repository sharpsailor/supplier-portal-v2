import type { RequestHandler } from "express";
import { z } from "zod";
import { advance_clock, now } from "./clock";
import { parse } from "./input";
import { run_deadlines } from "./scheduler";

const advance_body = z.object({ hours: z.number().positive().max(24 * 60) });

export const get_clock: RequestHandler = (_req, res) => void res.json({ now: now() });

// for testing only: moves time forward and runs the deadline checks at once
export const move_clock: RequestHandler = async (req, res) => {
  const { hours } = parse(advance_body, req.body);
  await advance_clock(hours);
  await run_deadlines();
  res.json({ now: now() });
};
