import type { RequestHandler } from "express";
import mongoose, { isValidObjectId } from "mongoose";
import { z } from "zod";
import { find_rfq, own_records, require_not_blocked } from "./access";
import { write_audit } from "./audit";
import { now } from "./clock";
import { HttpError } from "./http_error";
import { object_id, parse } from "./input";
import { Comment, User } from "./models";

const comment_body = z.object({
  // used for the buyer only; a supplier's thread comes from their sign-in
  company_id: object_id.optional(),
  node_name: z.string().min(1).max(200),
  position: z.tuple([z.number(), z.number(), z.number()]),
  text: z.string().trim().min(1).max(2000),
});
const edit_body = comment_body.pick({ text: true }); // the pin itself does not move

export const list_comments: RequestHandler = async (req, res) => {
  const user = res.locals.user;
  const rfq = await find_rfq(String(req.params.id), user);
  // staff may ask for one supplier's thread; for a supplier, own_records replaces whatever was asked
  const asked = req.query.company_id ? { company_id: parse(object_id, req.query.company_id) } : {};
  const comments = await Comment.find({ rfq_id: rfq._id, deleted_at: null, ...asked, ...own_records(user) }).sort({ created_at: 1 }).lean();
  const authors = await User.find({ _id: { $in: comments.map((c) => c.author_id) } }, { name: 1, role: 1 });
  res.json(
    comments.map((c) => {
      const author = authors.find((a) => String(a._id) === String(c.author_id));
      return { ...c, author: author && { name: author.name, role: author.role }, mine: String(c.author_id) === String(user._id) };
    }),
  );
};

export const add_comment: RequestHandler = async (req, res) => {
  const user = res.locals.user;
  const rfq = await find_rfq(String(req.params.id), user);
  const { company_id, ...pin } = parse(comment_body, req.body);

  let thread = user.company_id;
  if (user.role === "supplier") {
    // comments stay possible after the deadline, so only the company is checked
    await require_not_blocked(user);
  } else {
    if (!rfq.invitations.some((i) => String(i.company_id) === company_id)) {
      throw new HttpError(400, "company_id: choose a supplier on this RFQ");
    }
    thread = company_id;
  }
  const comment = await Comment.create({
    ...pin,
    rfq_id: rfq._id,
    part_id: rfq.part_id,
    company_id: thread,
    author_id: user._id,
    created_at: now(),
  });
  res.status(201).json(comment);
};

/**
 * Edit and delete share one rule: only the writer may, and anyone else is told
 * the comment does not exist. The change and its audit entry are saved together.
 */
async function change_own(req: Parameters<RequestHandler>[0], user: any, change: { text?: string; deleted_at?: Date; edited_at?: Date }) {
  const rfq = await find_rfq(String(req.params.id), user);
  const id = String(req.params.comment_id);
  if (user.role === "supplier") await require_not_blocked(user);
  await mongoose.connection.transaction(async (session) => {
    const before = isValidObjectId(id)
      ? await Comment.findOneAndUpdate(
          { _id: id, rfq_id: rfq._id, author_id: user._id, deleted_at: null, ...own_records(user) },
          change,
          { session, returnDocument: "before" },
        )
      : null;
    if (!before) throw new HttpError(404, "Comment not found");
    await write_audit(session, {
      actor_id: user._id,
      action: change.deleted_at ? "comment_deleted" : "comment_edited",
      entity: "comment",
      entity_id: before._id,
      from: change.deleted_at ? "shown" : before.text,
      to: change.text ?? "deleted",
    });
  });
}

export const edit_comment: RequestHandler = async (req, res) => {
  const { text } = parse(edit_body, req.body);
  await change_own(req, res.locals.user, { text, edited_at: now() });
  res.json({});
};

export const delete_comment: RequestHandler = async (req, res) => {
  await change_own(req, res.locals.user, { deleted_at: now() });
  res.json({});
};
