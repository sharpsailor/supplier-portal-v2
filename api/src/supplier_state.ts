import { supplier_states } from "./models";

export type SupplierState = (typeof supplier_states)[number];

// The whole rule: from each state, where a supplier may go. Anything not listed is illegal.
export const allowed_moves: Record<SupplierState, SupplierState[]> = {
  candidate: ["approved", "blocked"],
  approved: ["active", "blocked"],
  active: ["blocked"],
  blocked: [],
};

/** Returns null when the move is allowed, otherwise the reason it is not. */
export function move_error(from: SupplierState, to: SupplierState): string | null {
  if (allowed_moves[from].includes(to)) return null;
  if (from === to) return `This supplier is already ${from}`;
  if (from === "blocked") return "This supplier is blocked and cannot change state";
  return `A supplier cannot move from ${from} to ${to}`;
}
