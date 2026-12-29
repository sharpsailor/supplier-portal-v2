import type { RequestHandler } from "express";
import { z } from "zod";
import { find_rfq, own_records, require_not_blocked } from "./access";
import { now } from "./clock";
import { HttpError } from "./http_error";
import { object_id, parse } from "./input";
import { Comment } from "./models";

const comment_body = z.object({
  // used for the buyer only; a supplier's thread comes from their sign-in
  company_id: object_id.optional(),
  node_name: z.string().min(1).max(200),
  position: z.tuple([z.number(), z.number(), z.number()]),
  text: z.string().trim().min(1).max(2000),
});

export const list_comments: RequestHandler = async (req, res) => {
  const user = res.locals.user;
  const rfq = await find_rfq(String(req.params.id), user);
  // staff may ask for one supplier's thread; for a supplier, own_records replaces whatever was asked
  const asked = req.query.company_id ? { company_id: parse(object_id, req.query.company_id) } : {};
  res.json(await Comment.find({ rfq_id: rfq._id, ...asked, ...own_records(user) }).sort({ created_at: 1 }));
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
