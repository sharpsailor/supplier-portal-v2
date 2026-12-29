import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Text } from "@astryxdesign/core/Text";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Link } from "@astryxdesign/core/Link";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { VStack } from "@astryxdesign/core/VStack";
import { Clock, FolderOpen, Lock, Send } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { api, type Role } from "./api";
import { format_date, StatusBadge, status_name, time_left, use_data, type Rfq } from "./rfq";

const summary = {
  awaiting_approval: { icon: Clock, tone: "var(--color-warning)" },
  approved: { icon: Send, tone: "var(--color-accent)" },
  open: { icon: FolderOpen, tone: "var(--color-success)" },
  closed: { icon: Lock, tone: "var(--color-text-secondary)" },
};

export function RfqList({ role }: { role: Role }) {
  const { data, error, reload } = use_data<Rfq[]>("/rfqs");
  const [failed, set_failed] = useState("");
  const supplier = role === "supplier";

  async function send(id: string) {
    set_failed("");
    await api(`/rfqs/${id}/send`, { method: "POST" }).catch((e: Error) => set_failed(e.message));
    await reload();
  }

  // the manager's waiting work comes first
  const rows = [...(data ?? [])].sort((a, b) =>
    role === "manager" ? Number(b.status === "awaiting_approval") - Number(a.status === "awaiting_approval") : 0,
  );

  const all_columns: TableColumn<Rfq>[] = [
            { key: "number", header: "RFQ", renderCell: (r) => <Link href={`#/rfqs/${r._id}`}>{r.number}</Link> },
            { key: "part", header: "Part", renderCell: (r) => `${r.part.part_number} ${r.part.name}` },
            { key: "status", header: "Status", renderCell: (r) => <StatusBadge status={r.status} /> },
            { key: "invitations", header: "Suppliers", renderCell: (r) => r.invitations?.length },
            { key: "deadline_at", header: "Closes", renderCell: (r) => (
              <VStack>
                <Text>{format_date(r.deadline_at)}</Text>
                <Text type="supporting" color="secondary">{time_left(r)}</Text>
              </VStack>
            ) },
            {
              key: "action",
              header: "",
              renderCell: (r) =>
                role === "buyer" && r.status === "approved" ? (
                  <Button size="sm" variant="primary" label="Send" clickAction={() => send(r._id)} />
                ) : null,
            },
          ];
  const columns = all_columns.filter((column) => !supplier || !["invitations", "action"].includes(column.key));

  return (
    <VStack gap={5}>
      <HStack hAlign="between" vAlign="center">
        <VStack gap={1}>
          <Heading level={1}>{supplier ? "My invitations" : "Requests for quotation"}</Heading>
          <Text color="secondary">
            {supplier ? "Requests your company is invited to quote" : role === "buyer" ? "Create, send and follow your RFQs" : "Approve bid lists and follow every RFQ"}
          </Text>
        </VStack>
        {role === "buyer" && <Button variant="primary" label="New RFQ" href="#/rfqs/new" />}
      </HStack>
      {(failed || error) && <Banner status="error" title={failed || error} />}
      <div className="stats">
        {/* a supplier only ever sees open and closed RFQs */}
        {(supplier ? (["open", "closed"] as const) : (Object.keys(summary) as (keyof typeof summary)[])).map((status) => {
          const { icon: Icon, tone } = summary[status];
          return (
            <div key={status} className="stat" style={{ "--tone": tone } as CSSProperties}>
              <span className="stat-icon"><Icon size={20} /></span>
              <div>
                <b>{data?.filter((r) => r.status === status).length ?? "–"}</b>
                <span className="label">{status_name(status)}</span>
              </div>
            </div>
          );
        })}
      </div>
      {data && (
        <Card padding={3}>
        <Table
          data={rows}
          idKey="_id"
          hasHover
          emptyState={<EmptyState title="No RFQs yet" description={supplier ? "Invitations appear here when a buyer sends one." : "RFQs appear here once a buyer creates one."} />}
          columns={columns}
        />
        </Card>
      )}
    </VStack>
  );
}
