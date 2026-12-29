import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Link } from "@astryxdesign/core/Link";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useState } from "react";
import { api } from "./api";
import { SupplierPicker, use_data, type Part, type Rfq } from "./rfq";

export function NewRfq() {
  const { data: parts = [] } = use_data<Part[]>("/parts");
  const [part_id, set_part] = useState<string>();
  const [currency, set_currency] = useState("USD");
  const [company_ids, set_companies] = useState<string[]>([]);
  const [error, set_error] = useState("");
  // the usual case needs no click: the first part is already chosen
  const chosen_part = part_id ?? parts[0]?._id;

  async function create(submit: boolean) {
    set_error("");
    try {
      const rfq = await api<Rfq>("/rfqs", { method: "POST", body: { part_id: chosen_part, currency, company_ids } });
      // if submitting fails the draft is still there, and its page offers to submit again
      if (submit) await api(`/rfqs/${rfq._id}/submit`, { method: "POST" }).catch(() => {});
      location.hash = submit ? "#/rfqs" : `#/rfqs/${rfq._id}`;
    } catch (e) {
      set_error((e as Error).message);
    }
  }

  return (
    <VStack gap={4}>
      <Link href="#/rfqs">Back to all RFQs</Link>
      <Heading level={1}>New RFQ</Heading>
      <Grid columns={{ minWidth: 360, max: 2 }} gap={4} align="start">
      <Card padding={5}>
      <VStack gap={4}>
      <Selector
        label="Part"
        value={chosen_part}
        onChange={(value) => set_part(value ?? undefined)}
        options={parts.map((p) => ({ value: p._id, label: `${p.part_number} ${p.name}` }))}
      />
      <Selector label="Currency" value={currency} onChange={(value) => value && set_currency(value)} options={["USD", "EUR", "GBP", "INR"]} />
      <SupplierPicker value={company_ids} onChange={set_companies} />
      {error && <Banner status="error" title={error} />}
      <HStack gap={2}>
        <Button
          variant="primary"
          label="Create and submit for approval"
          isDisabled={!chosen_part || !company_ids.length}
          clickAction={() => create(true)}
        />
        <Button label="Save as draft" isDisabled={!chosen_part} clickAction={() => create(false)} />
      </HStack>
      </VStack>
      </Card>
      <Card padding={5}>
        <List header={<Heading level={2}>What happens next</Heading>} hasDividers>
          <ListItem label="1. The manager approves the bid list" description="They get an email. Rejecting returns it to draft." />
          <ListItem label="2. You send the RFQ" description="Each invited company gets its own email." />
          <ListItem label="3. Suppliers have 21 days" description="Counted from when the RFQ is sent, with a reminder on the last day." />
        </List>
      </Card>
      </Grid>
    </VStack>
  );
}
