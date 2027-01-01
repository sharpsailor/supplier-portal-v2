import { stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { RequestHandler } from "express";
import { find_rfq } from "./access";
import { HttpError } from "./http_error";
import { Part } from "./models";

/** The part's 3D model. A model is reached only through an RFQ the user may see. */
export const get_model: RequestHandler = async (req, res) => {
  const rfq = await find_rfq(String(req.params.id), res.locals.user);
  const part = await Part.findById(rfq.part_id);
  const path = resolve(process.env.MODEL_DIR ?? "models", join("/", part?.model_file ?? "").slice(1));
  const file = await stat(path).catch(() => null);
  if (!file?.isFile()) throw new HttpError(404, "This part has no 3D model");
  // the size before compression, so the screen can show how far the download has got
  res.set({ "Content-Type": "model/gltf-binary", "X-File-Size": String(file.size), "Cache-Control": "private, max-age=3600" });
  res.sendFile(path);
};
