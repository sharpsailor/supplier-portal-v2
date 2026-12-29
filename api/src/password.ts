import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// stored as salt:hash, using Node's built-in scrypt
export function hash_password(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verify_password(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  // constant-time comparison, so response time does not leak the hash
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, "hex"));
}
