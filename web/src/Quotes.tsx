import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useState } from "react";
import { api } from "./api";
import { format_date, use_data } from "./rfq";

type Quote = { _id: string; company_id: string; version: number; lines: { total_unit_price: number }[]; submitted_at: string };

type Props = { rfq_id: string; currency: string; can_quote: boolean; company_name?: (id: string) => string };

export function Quotes({ rfq_id, currency, can_quote, company_name }: Props) {
  const { data: quotes, error, reload } = use_data<Quote[]>(`/rfqs/${rfq_id}/quotes`);
  const [price, set_price] = useState<number | null>(null);
  const [failed, set_failed] = useState("");

  async function submit() {
    set_failed("");
    try {
      await api(`/rfqs/${rfq_id}/quotes`, { method: "POST", body: { total_unit_price: price } });
      set_price(null);
    } catch (e) {
      set_failed((e as Error).message);
    }
    await reload();
  }

  const columns: TableColumn<Quote>[] = [
    ...(company_name ? [{ key: "company_id", header: "Supplier", renderCell: (q: Quote) => company_name(q.company_id) }] : []),
    { key: "version", header: "Version", renderCell: (q) => `v${q.version}` },
    { key: "price", header: `Unit price (${currency})`, renderCell: (q) => q.lines[0].total_unit_price.toFixed(2) },
    { key: "submitted_at", header: "Submitted", renderCell: (q) => format_date(q.submitted_at) },
  ];

  return (
    <Card padding={5}>
      <VStack gap={3}>
        <Heading level={2}>{company_name ? "Quotes received" : "Your quote"}</Heading>
        {can_quote && (
          <HStack gap={2} vAlign="end">
            <NumberInput label={`Total unit price (${currency})`} value={price} onChange={set_price} />
            <Button variant="primary" label={quotes?.length ? "Submit new version" : "Submit quote"} isDisabled={!price || price <= 0} clickAction={submit} />
          </HStack>
        )}
        {(failed || error) && <Banner status="error" title={failed || error} />}
        {quotes && (quotes.length ? <Table data={[...quotes].reverse()} idKey="_id" columns={columns} /> : <Text color="secondary">No quote yet.</Text>)}
      </VStack>
    </Card>
  );
}
