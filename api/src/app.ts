import express, { type ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import { login, require_auth, require_role } from "./auth";
import { list_audit, verify_audit } from "./audit_routes";
import { get_clock, move_clock } from "./clock_routes";
import { correct_field, get_extraction, list_failed_jobs, retry_job } from "./extraction_routes";
import { add_comment, delete_comment, edit_comment, list_comments } from "./comment_routes";
import { HttpError } from "./http_error";
import { get_model } from "./model_routes";
import { Company, Part } from "./models";
import { download_file, list_files, stream_uploads, upload_file } from "./upload_routes";
import { create_rfq, get_rfq, list_quotes, list_rfqs, rfq_action, set_bid_list, submit_quote } from "./rfq_routes";
import { change_status } from "./supplier_routes";
import { allowed_moves } from "./supplier_state";

// the routes live here, apart from startup, so tests can use the app directly
export const app = express();
app.use(express.json());

app.get("/health", (_req, res) => {
  const ok = mongoose.connection.readyState === 1;
  res.status(ok ? 200 : 503).json({ ok });
});

app.post("/auth/login", login);

app.get("/me", require_auth, (_req, res) => {
  const { name, email, role, company_id } = res.locals.user;
  res.json({ name, email, role, company_id });
});

app.get("/suppliers", require_auth, require_role("buyer", "manager"), async (_req, res) => {
  const companies = await Company.find({}, { name: 1, status: 1 }).sort({ name: 1 });
  // moves: where each one may go next, so the screen offers nothing the state machine refuses
  res.json(companies.map(({ _id, name, status }) => ({ _id, name, status, moves: allowed_moves[status] })));
});

app.patch("/suppliers/:id/status", require_auth, require_role("manager"), change_status);

const buyer = require_role("buyer");
const manager = require_role("manager");
const supplier = require_role("supplier");
const staff = require_role("buyer", "manager");

app.get("/parts", require_auth, staff, async (_req, res) => {
  res.json(await Part.find({}, { part_number: 1, name: 1 }).sort({ part_number: 1 }));
});

app.get("/rfqs", require_auth, list_rfqs);
app.post("/rfqs", require_auth, buyer, create_rfq);
app.get("/rfqs/:id", require_auth, get_rfq);
app.put("/rfqs/:id/bid-list", require_auth, buyer, set_bid_list);
app.post("/rfqs/:id/submit", require_auth, buyer, rfq_action("submit"));
app.post("/rfqs/:id/approve", require_auth, manager, rfq_action("approve"));
app.post("/rfqs/:id/reject", require_auth, manager, rfq_action("reject"));
app.post("/rfqs/:id/send", require_auth, buyer, rfq_action("send"));
app.get("/rfqs/:id/quotes", require_auth, list_quotes);
app.post("/rfqs/:id/quotes", require_auth, supplier, submit_quote);

// sign-in and role are checked before the upload is read
const workbook = express.raw({ type: "application/octet-stream", limit: "30mb" });
app.post("/rfqs/:id/files", require_auth, supplier, workbook, upload_file);
app.get("/rfqs/:id/files", require_auth, list_files);
app.get("/rfqs/:id/files/events", require_auth, stream_uploads);
app.get("/files/:id", require_auth, download_file);
app.get("/rfqs/:id/model", require_auth, get_model);
app.get("/rfqs/:id/comments", require_auth, list_comments);
app.post("/rfqs/:id/comments", require_auth, require_role("buyer", "supplier"), add_comment);
app.put("/rfqs/:id/comments/:comment_id", require_auth, require_role("buyer", "supplier"), edit_comment);
app.delete("/rfqs/:id/comments/:comment_id", require_auth, require_role("buyer", "supplier"), delete_comment);

// read only: there is no route that edits or deletes an entry
app.get("/audit", require_auth, manager, list_audit);
app.get("/audit/verify", require_auth, manager, verify_audit);

app.get("/files/:id/extraction", require_auth, staff, get_extraction);
app.put("/files/:id/corrections", require_auth, buyer, correct_field);
app.get("/jobs/failed", require_auth, manager, list_failed_jobs);
app.post("/jobs/:id/retry", require_auth, manager, retry_job);

app.get("/clock", require_auth, get_clock);
// a test tool, off unless asked for
if (process.env.CLOCK_CONTROLS === "true") app.post("/clock/advance", require_auth, manager, move_clock);

// must come after the routes
const on_error: ErrorRequestHandler = (error, _req, res, next) => {
  if (error instanceof HttpError) return void res.status(error.status).json({ error: error.message });
  next(error);
};
app.use(on_error);
