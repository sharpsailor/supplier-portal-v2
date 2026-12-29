import express from "express";
import mongoose from "mongoose";
import { login, require_auth, require_role } from "./auth";
import { Company } from "./models";
import { change_status } from "./supplier_routes";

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
  res.json(await Company.find({}, { name: 1, status: 1 }).sort({ name: 1 }));
});

app.patch("/suppliers/:id/status", require_auth, require_role("manager"), change_status);
