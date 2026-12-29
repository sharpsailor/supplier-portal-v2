import type { RequestHandler } from "express";
import { HttpError } from "./http_error";
import { User } from "./models";
import { file_for_download, list_uploads, save_upload } from "./upload_service";

// the body is the file itself
export const upload_file: RequestHandler = async (req, res) => {
  const name = String(req.query.name ?? "");
  res.status(201).json(await save_upload(String(req.params.id), res.locals.user, name, req.body));
};

export const list_files: RequestHandler = async (req, res) => {
  res.json(await list_uploads(String(req.params.id), res.locals.user));
};

// the only way to read a file: there are no public links
export const download_file: RequestHandler = async (req, res) => {
  const { path, name } = await file_for_download(String(req.params.id), res.locals.user);
  res.download(path, name);
};

const max_streams = 5;
const open_streams = new Map<string, number>(); // per user, in this process

/**
 * Server-Sent Events: the connection stays open and the upload list is sent again
 * each time it changes. Every read reloads the user, so it follows the same rules
 * as a new request, and the stream ends when the sign-in expires.
 */
export const stream_uploads: RequestHandler = async (req, res) => {
  const user_id = String(res.locals.user._id);
  const count = open_streams.get(user_id) ?? 0;
  if (count >= max_streams) throw new HttpError(429, "Too many live connections open");

  // set up cleanup before anything is awaited, so an early disconnect is not missed
  let timer: NodeJS.Timeout | undefined;
  let closed = false;
  open_streams.set(user_id, count + 1);
  res.on("close", () => {
    closed = true;
    clearTimeout(timer);
    open_streams.set(user_id, open_streams.get(user_id)! - 1);
  });

  const read = async () => {
    if (Date.now() >= res.locals.expires_at) throw new HttpError(401, "Please sign in");
    const user = await User.findById(user_id);
    if (!user) throw new HttpError(401, "Please sign in");
    return JSON.stringify(await list_uploads(String(req.params.id), user));
  };

  let last = await read(); // a 404 is still an ordinary response here
  if (closed) return;
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "X-Accel-Buffering": "no", // stops nginx holding events back
  });
  res.write(`event: uploads\ndata: ${last}\n\n`);

  // ponytail: one database read a second per open screen; switch to change streams if there are many
  let quiet = 0;
  const tick = async () => {
    try {
      const next = await read();
      if (closed) return;
      if (next !== last) {
        last = next;
        quiet = 0;
        res.write(`event: uploads\ndata: ${next}\n\n`);
      } else if (++quiet >= 15) {
        quiet = 0;
        res.write(": keep-alive\n\n");
      }
      // the next read is planned only after this one, so slow reads never pile up
      timer = setTimeout(tick, 1000);
    } catch {
      res.end(); // no longer allowed, or the database is gone: the screen reconnects
    }
  };
  timer = setTimeout(tick, 1000);
};
