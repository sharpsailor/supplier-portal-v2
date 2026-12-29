// What every RFQ screen shares.
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxList, CheckboxListItem } from "@astryxdesign/core/CheckboxList";
import { HStack } from "@astryxdesign/core/HStack";
import { VStack } from "@astryxdesign/core/VStack";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

export type Company = { _id: string; name: string; status: "candidate" | "approved" | "active" | "blocked" };
export type Part = { _id: string; part_number: string; name: string };
export type RfqStatus = "draft" | "awaiting_approval" | "approved" | "open" | "closed";
export type Rfq = {
  _id: string;
  number: string;
  part: Part;
  currency: string;
  status: RfqStatus;
  deadline_at?: string;
  invitations?: { company_id: string; name: string; status: Company["status"] }[]; // never sent to a supplier
};

const statuses = {
  draft: ["neutral", "Draft"],
  awaiting_approval: ["warning", "Awaiting approval"],
  approved: ["info", "Approved, not sent"],
  open: ["success", "Open"],
  closed: ["neutral", "Closed"],
} as const;

export const StatusBadge = ({ status }: { status: RfqStatus }) => (
  <Badge variant={statuses[status][0]} label={statuses[status][1]} />
);

export const stages: RfqStatus[] = ["draft", "awaiting_approval", "approved", "open", "closed"];
export const status_name = (status: RfqStatus) => statuses[status][1];

/** "in 20 days", for an RFQ that is still open. */
export function time_left(rfq: Rfq) {
  if (rfq.status !== "open" || !rfq.deadline_at) return "";
  const days = Math.floor((new Date(rfq.deadline_at).getTime() - Date.now()) / 86_400_000);
  return days >= 1 ? `${days} day${days > 1 ? "s" : ""} left` : "Closes today";
}

export const eligible = (company: { status: Company["status"] }) =>
  company.status === "approved" || company.status === "active";

export const format_date = (value?: string) =>
  value ? new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "Set when sent";

/** Loads, then refreshes every few seconds, so another user's step appears without a reload. */
export function use_data<T>(path: string) {
  const [data, set_data] = useState<T>();
  const [error, set_error] = useState("");
  const reload = useCallback(
    () =>
      api<T>(path).then(
        (value) => {
          set_data(value);
          set_error("");
        },
        (e: Error) => set_error(e.message),
      ),
    [path],
  );
  useEffect(() => {
    reload();
    const timer = setInterval(reload, 5000);
    window.addEventListener("focus", reload);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", reload);
    };
  }, [reload]);
  return { data, error, reload };
}

export function SupplierPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { data: companies = [] } = use_data<Company[]>("/suppliers");
  return (
    <VStack gap={2}>
      <HStack>
        <Button size="sm" label="Select all eligible" onClick={() => onChange(companies.filter(eligible).map((c) => c._id))} />
      </HStack>
      <CheckboxList label="Suppliers to invite" value={value} onChange={onChange} hasDividers>
        {companies.map((company) => (
          <CheckboxListItem
            key={company._id}
            value={company._id}
            label={company.name}
            description={eligible(company) ? company.status : `${company.status}: cannot be invited`}
            // a ticked supplier who is no longer eligible can still be unticked
            isDisabled={!eligible(company) && !value.includes(company._id)}
          />
        ))}
      </CheckboxList>
    </VStack>
  );
}
