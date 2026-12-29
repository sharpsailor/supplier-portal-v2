import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { HttpError } from "./http_error";

export const object_id = z.string().refine((value) => isValidObjectId(value), "not a valid id");

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new HttpError(400, `${issue.path.join(".") || "body"}: ${issue.message}`);
}
