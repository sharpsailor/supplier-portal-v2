import { randomBytes, scryptSync } from "node:crypto";

// stored as salt:hash, using Node's built-in scrypt
export function hash_password(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
