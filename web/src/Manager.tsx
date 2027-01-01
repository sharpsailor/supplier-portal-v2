// The manager's own screens: supplier status, audit log and uploads that gave up.
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useState } from "react";
import { api } from "./api";
import { eligible, format_date, use_data, type Company } from "./rfq";

type Supplier = Company & { moves: Company["status"][] };

export function Suppliers() {
  const { data, error, reload } = use_data<Supplier[]>("/suppliers");
  const [chosen, set_chosen] = useState<Record<string, string>>({});
  const [failed, set_failed] = useState("");

  async function save(id: string) {
    set_failed("");
    try {
      await api(`/suppliers/${id}/status`, { method: "PATCH", body: { status: chosen[id] } });
    } catch (e) {
      set_failed((e as Error).message);
    }
    set_chosen(({ [id]: _, ...rest }) => rest);
    await reload();
  }

  const columns: TableColumn<Supplier>[] = [
    { key: "name", header: "Supplier" },
    { key: "status", header: "Status", renderCell: (s) => <Badge variant={eligible(s) ? "success" : "error"} label={s.status} /> },
    {
      key: "moves",
      header: "Change status",
      renderCell: (s) =>
        s.moves.length ? (
          <HStack gap={2}>
            <select aria-label={`New status for ${s.name}`} value={chosen[s._id] ?? ""} onChange={(e) => set_chosen({ ...chosen, [s._id]: e.target.value })}>
              <option value="">Choose…</option>
              {s.moves.map((move) => (
                <option key={move} value={move}>{move}</option>
              ))}
            </select>
            <Button size="sm" label="Save" isDisabled={!chosen[s._id]} clickAction={() => save(s._id)} />
          </HStack>
        ) : (
          <Text type="supporting">No further changes</Text>
        ),
    },
  ];

  return (
    <VStack gap={4}>
      <Heading level={1}>Suppliers</Heading>
      {(failed || error) && <Banner status="error" title={failed || error} />}
      <Card padding={5}>
        <VStack gap={3}>
          <Text type="supporting">Only approved and active suppliers can be invited. Blocking cannot be undone.</Text>
          {data && <Table data={data} idKey="_id" columns={columns} />}
        </VStack>
      </Card>
    </VStack>
  );
}

type Entry = { seq: number; at: string; who: string; action: string; entity: string; what: string; from: string; to: string };
type Check = { valid: boolean; entries?: number; broken_at?: number };

const page_size = 50;

export function AuditLog() {
  const [entity, set_entity] = useState("");
  // entries older than this number, or the newest when unset
  const [before, set_before] = useState<number>();
  const query = `limit=${page_size}${entity && `&entity=${entity}`}${before ? `&before=${before}` : ""}`;
  const { data, error } = use_data<Entry[]>(`/audit?${query}`);
  const [check, set_check] = useState<Check>();
  const [failed, set_failed] = useState("");

  async function verify() {
    set_failed("");
    await api<Check>("/audit/verify").then(set_check, (e: Error) => set_failed(e.message));
  }

  const columns: TableColumn<Entry>[] = [
    { key: "seq", header: "No." },
    { key: "at", header: "When", renderCell: (e) => format_date(e.at) },
    { key: "who", header: "Who" },
    { key: "action", header: "Action", renderCell: (e) => e.action.replaceAll("_", " ") },
    { key: "what", header: "On", renderCell: (e) => e.what },
    { key: "change", header: "Change", renderCell: (e) => `${e.from} → ${e.to}` },
  ];

  return (
    <VStack gap={4}>
      <Heading level={1}>Audit log</Heading>
      {(failed || error) && <Banner status="error" title={failed || error} />}
      {check && (
        <Banner
          status={check.valid ? "success" : "error"}
          title={check.valid ? `Verified: ${check.entries} entries, none changed or removed` : `Tampering found at entry ${check.broken_at}`}
        />
      )}
      <Card padding={5}>
        <VStack gap={3}>
          <HStack hAlign="between" vAlign="center">
            <select
              aria-label="Show entries about"
              value={entity}
              onChange={(e) => {
                set_entity(e.target.value);
                set_before(undefined);
              }}
            >
              <option value="">Everything</option>
              <option value="company">Suppliers</option>
              <option value="rfq">RFQs</option>
              <option value="quote">Quotes</option>
              <option value="file">Files and corrections</option>
              <option value="comment">Edited and deleted comments</option>
            </select>
            <Button label="Verify the log" clickAction={verify} />
          </HStack>
          {data && (data.length ? <Table data={data} idKey="seq" columns={columns} /> : <Text color="secondary">No entries.</Text>)}
          <HStack gap={2}>
            {before && <Button size="sm" label="Newest" onClick={() => set_before(undefined)} />}
            {data?.length === page_size && <Button size="sm" label="Older" onClick={() => set_before(data.at(-1)!.seq)} />}
          </HStack>
        </VStack>
      </Card>
    </VStack>
  );
}

type Job = { _id: string; file?: string; company?: string; rfq?: string; attempts: number; error?: string };

export function FailedUploads() {
  const { data, error, reload } = use_data<Job[]>("/jobs/failed");
  const [failed, set_failed] = useState("");

  async function retry(id: string) {
    set_failed("");
    await api(`/jobs/${id}/retry`, { method: "POST" }).catch((e: Error) => set_failed(e.message));
    await reload();
  }

  const columns: TableColumn<Job>[] = [
    { key: "rfq", header: "RFQ" },
    { key: "company", header: "Supplier" },
    { key: "file", header: "File" },
    { key: "attempts", header: "Attempts" },
    { key: "error", header: "Why it failed" },
    { key: "retry", header: "", renderCell: (j) => <Button size="sm" label="Retry" clickAction={() => retry(j._id)} /> },
  ];

  return (
    <VStack gap={4}>
      <Heading level={1}>Failed uploads</Heading>
      {(failed || error) && <Banner status="error" title={failed || error} />}
      <Card padding={5}>
        {data && (data.length ? <Table data={data} idKey="_id" columns={columns} /> : <Text color="secondary">Nothing has failed.</Text>)}
      </Card>
    </VStack>
  );
}
