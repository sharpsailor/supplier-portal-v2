import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Link } from "@astryxdesign/core/Link";
import { Table } from "@astryxdesign/core/Table";
import { VStack } from "@astryxdesign/core/VStack";
import { useState } from "react";
import { api, type Role } from "./api";
import { format_date, StatusBadge, use_data, type Rfq } from "./rfq";

export function RfqList({ role }: { role: Role }) {
  const { data, error, reload } = use_data<Rfq[]>("/rfqs");
  const [failed, set_failed] = useState("");

  async function send(id: string) {
    set_failed("");
    await api(`/rfqs/${id}/send`, { method: "POST" }).catch((e: Error) => set_failed(e.message));
    await reload();
  }

  // the manager's waiting work comes first
  const rows = [...(data ?? [])].sort((a, b) =>
    role === "manager" ? Number(b.status === "awaiting_approval") - Number(a.status === "awaiting_approval") : 0,
  );

  return (
    <VStack gap={4}>
      <HStack hAlign="between" vAlign="center">
        <Heading level={1}>Requests for quotation</Heading>
        {role === "buyer" && <Button variant="primary" label="New RFQ" href="#/rfqs/new" />}
      </HStack>
      {(failed || error) && <Banner status="error" title={failed || error} />}
      {data && (
        <Table
          data={rows}
          idKey="_id"
          hasHover
          emptyState={<EmptyState title="No RFQs yet" description="Create one to invite suppliers to quote." />}
          columns={[
            { key: "number", header: "RFQ", renderCell: (r) => <Link href={`#/rfqs/${r._id}`}>{r.number}</Link> },
            { key: "part", header: "Part", renderCell: (r) => `${r.part.part_number} ${r.part.name}` },
            { key: "status", header: "Status", renderCell: (r) => <StatusBadge status={r.status} /> },
            { key: "invitations", header: "Suppliers", renderCell: (r) => r.invitations.length },
            { key: "deadline_at", header: "Closes", renderCell: (r) => format_date(r.deadline_at) },
            {
              key: "action",
              header: "",
              renderCell: (r) =>
                role === "buyer" && r.status === "approved" ? (
                  <Button size="sm" variant="primary" label="Send" clickAction={() => send(r._id)} />
                ) : null,
            },
          ]}
        />
      )}
    </VStack>
  );
}
