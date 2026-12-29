import { randomBytes } from "node:crypto";
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { roles, User } from "./models";
import { hash_password, verify_password } from "./password";

// No secret in the code: without JWT_SECRET a random one is made, and a restart signs everyone out.
const secret = process.env.JWT_SECRET || randomBytes(32).toString("hex");
// used when the email is unknown, so both cases take the same time
const dummy_hash = hash_password(randomBytes(16).toString("hex"));

const login_body = z.object({ email: z.string(), password: z.string(), role: z.enum(roles) });

// ponytail: no rate limit on sign-in; add one before real suppliers use it
export const login: RequestHandler = async (req, res) => {
  const body = login_body.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: "email, password and role are required" });

  const { email, password, role } = body.data;
  const user = await User.findOne({ email: email.toLowerCase() });
  const password_ok = verify_password(password, user?.password_hash ?? dummy_hash);
  // one message for every failure, so it does not reveal which part was wrong
  if (!user || !password_ok || user.role !== role) {
    return void res.status(401).json({ error: "Wrong email, password or user type" });
  }
  // the token carries only the user id; role and company are read from the database
  const token = jwt.sign({ sub: user.id }, secret, { expiresIn: "8h" });
  res.json({ token, user: { name: user.name, role: user.role, company_id: user.company_id } });
};

export const require_auth: RequestHandler = async (req, res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  let user_id: string | undefined;
  let expires_at = 0;
  try {
    const payload = jwt.verify(token ?? "", secret, { algorithms: ["HS256"] });
    if (typeof payload !== "string") {
      user_id = payload.sub;
      expires_at = (payload.exp ?? 0) * 1000;
    }
  } catch {
    // invalid or expired: handled below
  }
  const user = user_id ? await User.findById(user_id) : null;
  if (!user) return void res.status(401).json({ error: "Please sign in" });
  res.locals.user = user;
  res.locals.expires_at = expires_at; // for connections that stay open
  next();
};

export const require_role =
  (...allowed: (typeof roles)[number][]): RequestHandler =>
  (_req, res, next) => {
    if (!allowed.includes(res.locals.user.role)) {
      return void res.status(403).json({ error: "Your role cannot do this" });
    }
    next();
  };
