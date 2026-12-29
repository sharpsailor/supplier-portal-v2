import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Link } from "@astryxdesign/core/Link";
import { Table } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useState } from "react";
import { api, type Role } from "./api";
import { eligible, format_date, StatusBadge, SupplierPicker, use_data, type Rfq, type RfqStatus } from "./rfq";

// which button each role sees in each state; the API checks both again
const actions: Partial<Record<`${Role}:${RfqStatus}`, { action: string; label: string; primary?: boolean }[]>> = {
  "buyer:draft": [{ action: "submit", label: "Submit for approval", primary: true }],
  "buyer:approved": [{ action: "send", label: "Send to suppliers", primary: true }],
  "manager:awaiting_approval": [
    { action: "approve", label: "Approve", primary: true },
    { action: "reject", label: "Reject" },
  ],
};

export function RfqPage({ id, role }: { id: string; role: Role }) {
  const { data: rfq, error, reload } = use_data<Rfq>(`/rfqs/${id}`);
  const [failed, set_failed] = useState("");
  // the bid list being edited, or undefined when not editing
  const [picked, set_picked] = useState<string[]>();

  async function call(path: string, method: string, body?: unknown) {
    set_failed("");
    try {
      await api(`/rfqs/${id}${path}`, { method, body });
      set_picked(undefined);
    } catch (e) {
      set_failed((e as Error).message);
    }
    await reload();
  }

  const can_edit = role === "buyer" && (rfq?.status === "draft" || rfq?.status === "approved");

  return (
    <VStack gap={4}>
      <Link href="#/rfqs">Back to all RFQs</Link>
      {(failed || error) && <Banner status="error" title={failed || error} />}
      {rfq && (
        <>
          <HStack gap={3} vAlign="center">
            <Heading level={1}>{rfq.number}</Heading>
            <StatusBadge status={rfq.status} />
          </HStack>
          <Text>
            {rfq.part.part_number} {rfq.part.name} · {rfq.currency} · Closes: {format_date(rfq.deadline_at)}
          </Text>
          <HStack gap={2}>
            {actions[`${role}:${rfq.status}`]?.map((a) => (
              <Button key={a.action} variant={a.primary ? "primary" : "secondary"} label={a.label} clickAction={() => call(`/${a.action}`, "POST")} />
            ))}
          </HStack>

          <HStack hAlign="between" vAlign="center">
            <Heading level={2}>Invited suppliers</Heading>
            {can_edit && !picked && (
              <Button size="sm" label="Change list" onClick={() => set_picked(rfq.invitations.map((i) => i.company_id))} />
            )}
          </HStack>
          {picked ? (
            <VStack gap={3} maxWidth={560}>
              {rfq.status === "approved" && <Banner status="warning" title="Changing the list sends the RFQ back for approval" />}
              <SupplierPicker value={picked} onChange={set_picked} />
              <HStack gap={2}>
                <Button variant="primary" label="Save list" clickAction={() => call("/bid-list", "PUT", { company_ids: picked })} />
                <Button label="Cancel" onClick={() => set_picked(undefined)} />
              </HStack>
            </VStack>
          ) : (
            <Table
              data={rfq.invitations}
              idKey="company_id"
              columns={[
                { key: "name", header: "Supplier" },
                {
                  key: "status",
                  header: "Supplier status",
                  renderCell: (i) => <Badge variant={eligible(i) ? "success" : "error"} label={i.status} />,
                },
              ]}
            />
          )}
        </>
      )}
    </VStack>
  );
}
