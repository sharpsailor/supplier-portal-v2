import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Link } from "@astryxdesign/core/Link";
import { Table } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { lazy, Suspense, useState } from "react";
import { ErrorBoundary } from "./ErrorBoundary";
import { api, type Role } from "./api";
import { Comparison } from "./Comparison";
import { Quotes } from "./Quotes";
import { Uploads } from "./Uploads";
import { eligible, format_date, stages, StatusBadge, status_name, SupplierPicker, time_left, use_data, type Rfq, type RfqStatus } from "./rfq";

// three.js is big, so it is only downloaded when an RFQ is opened
const Model3D = lazy(() => import("./Model3D"));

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

  // only staff are told who is invited
  const company_name =
    role === "supplier" ? undefined : (company_id: string) => rfq?.invitations?.find((i) => i.company_id === company_id)?.name ?? "Removed supplier";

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
          <Grid columns={{ minWidth: 360, max: 2 }} gap={4} align="start">
            <Card padding={5}>
              <VStack gap={4}>
                <Heading level={2}>Details</Heading>
                {role !== "supplier" && <ProgressBar
                  label={`Step ${stages.indexOf(rfq.status) + 1} of ${stages.length}: ${status_name(rfq.status)}`}
                  value={stages.indexOf(rfq.status) + 1}
                  max={stages.length}
                />}
                <MetadataList>
                  <MetadataListItem label="Part">{rfq.part.part_number} {rfq.part.name}</MetadataListItem>
                  <MetadataListItem label="Currency">{rfq.currency}</MetadataListItem>
                  <MetadataListItem label="Closes">{format_date(rfq.deadline_at)}</MetadataListItem>
                  {time_left(rfq) && <MetadataListItem label="Time left">{time_left(rfq)}</MetadataListItem>}
                </MetadataList>
                <HStack gap={2}>
                  {actions[`${role}:${rfq.status}`]?.map((a) => (
                    <Button key={a.action} variant={a.primary ? "primary" : "secondary"} label={a.label} clickAction={() => call(`/${a.action}`, "POST")} />
                  ))}
                </HStack>
              </VStack>
            </Card>

            {role === "supplier" ? (
              <Quotes rfq_id={id} currency={rfq.currency} can_quote={rfq.status === "open"} />
            ) : (
            <Card padding={5}>
              <VStack gap={3}>
          <HStack hAlign="between" vAlign="center">
            <Heading level={2}>Invited suppliers</Heading>
            {can_edit && !picked && (
              <Button size="sm" label="Change list" onClick={() => set_picked(rfq.invitations?.map((i) => i.company_id))} />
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
              data={rfq.invitations ?? []}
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
              </VStack>
            </Card>
            )}
          </Grid>

          <ErrorBoundary message="The 3D viewer could not be loaded. Reload the page to try again.">
            <Suspense fallback={<Text color="secondary">Loading the 3D viewer…</Text>}>
              <Model3D rfq={rfq} role={role} />
            </Suspense>
          </ErrorBoundary>

          {(rfq.status === "open" || rfq.status === "closed") && (
            <>
              {role !== "supplier" && <Comparison rfq={rfq} can_correct={role === "buyer"} />}
              <Uploads rfq_id={id} can_upload={role === "supplier" && rfq.status === "open"} company_name={company_name} />
              {role !== "supplier" && <Quotes rfq_id={id} currency={rfq.currency} can_quote={false} company_name={company_name} />}
            </>
          )}
        </>
      )}
    </VStack>
  );
}
