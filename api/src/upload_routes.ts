import type { RequestHandler } from "express";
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

/**
 * Server-Sent Events: the connection stays open and the upload list is sent again
 * each time it changes. The same access rules as list_files apply to every read.
 */
export const stream_uploads: RequestHandler = async (req, res) => {
  const read = () => list_uploads(String(req.params.id), res.locals.user);
  let last = JSON.stringify(await read()); // a 404 is still an ordinary response here

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "X-Accel-Buffering": "no", // stops nginx holding events back
  });
  res.write(`event: uploads\ndata: ${last}\n\n`);

  // ponytail: one database read a second per open screen; switch to change streams if there are many
  let quiet = 0;
  const timer = setInterval(async () => {
    try {
      const next = JSON.stringify(await read());
      if (next !== last) {
        last = next;
        quiet = 0;
        res.write(`event: uploads\ndata: ${next}\n\n`);
      } else if (++quiet >= 15) {
        quiet = 0;
        res.write(": keep-alive\n\n");
      }
    } catch {
      res.end(); // no longer allowed, or the database is gone: the screen reconnects
    }
  }, 1000);
  res.on("close", () => clearInterval(timer));
};
