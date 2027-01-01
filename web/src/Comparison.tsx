// Quotes side by side: one column per invited supplier (one per row, if a workbook has several).
import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useEffect, useState } from "react";
import { api } from "./api";
import { use_data, type Rfq } from "./rfq";

const costs = ["material", "process", "overhead", "tooling", "logistics", "margin"];
const fields = [
  ["part_number", "Part number"],
  ["material", "Material"],
  ["process", "Process"],
  ["overhead", "Overhead"],
  ["tooling", "Tooling"],
  ["logistics", "Logistics"],
  ["margin", "Margin"],
  ["total_unit_price", "Total unit price"],
  ["currency", "Currency"],
];

type Cell = { value: number | string | null; confidence: number; reasons: string[]; correction?: { value: number | string } };
type Line = Record<string, Cell>;
type File = { _id: string; company_id: string; original_name: string; uploaded_at: string; status: string };
type Quote = { company_id: string; version: number; lines: { total_unit_price: number }[] };

const current = (cell?: Cell) => cell?.correction?.value ?? cell?.value ?? null;

/** Why a figure is still in doubt. Totals and currency are checked again, so a correction counts. */
function doubts(line: Line, field: string, currency: string) {
  const cell = line[field];
  let reasons = cell.correction ? [] : cell.reasons.filter((r) => !/^(does not match|cannot be checked|differs from)/.test(r));
  const value = current(cell);
  if (field === "currency" && value && value !== currency) reasons = [...reasons, `differs from the RFQ currency ${currency}`];
  if (field === "total_unit_price" && value !== null) {
    const parts = costs.map((name) => current(line[name]));
    const sum = parts.reduce<number>((a, b) => a + Number(b), 0);
    if (parts.includes(null)) reasons = [...reasons, "cannot be checked: a cost is missing"];
    else if (Math.abs(sum - Number(value)) > 0.01) reasons = [...reasons, `its parts add up to ${Math.round(sum * 100) / 100}`];
  }
  return reasons;
}

function Figure({ cell, field, label, reasons, save }: { cell: Cell; field: string; label: string; reasons: string[]; save?: (value: number | string) => Promise<void> }) {
  const [draft, set_draft] = useState<string>();
  const value = current(cell);
  const text = value === null ? "Missing" : String(value);
  const numeric = field !== "part_number" && field !== "currency";

  return (
    <td className={reasons.length ? "flagged" : undefined}>
      {draft !== undefined && save ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(numeric ? Number(draft) : field === "currency" ? draft.toUpperCase() : draft).then(() => set_draft(undefined), () => {});
          }}
          onKeyDown={(e) => e.key === "Escape" && set_draft(undefined)}
        >
          <input
            autoFocus
            required
            aria-label={label}
            type={numeric ? "number" : "text"}
            min={0}
            step="any"
            maxLength={field === "currency" ? 3 : 100}
            value={draft}
            onChange={(e) => set_draft(e.target.value)}
          />
          <button type="submit">Save</button>
          <button type="button" onClick={() => set_draft(undefined)}>Cancel</button>
        </form>
      ) : save ? (
        <button className="figure" title="Click to correct" aria-label={`Correct ${label}: ${text}`} onClick={() => set_draft(String(value ?? ""))}>
          {text}
        </button>
      ) : (
        text
      )}
      {cell.correction && <small>Corrected. Was {cell.value ?? "missing"}</small>}
      {reasons.map((reason) => (
        <small key={reason}>⚠ {reason}</small>
      ))}
    </td>
  );
}

export function Comparison({ rfq, can_correct }: { rfq: Rfq; can_correct: boolean }) {
  const { data: files, error } = use_data<File[]>(`/rfqs/${rfq._id}/files`);
  const { data: quotes } = use_data<Quote[]>(`/rfqs/${rfq._id}/quotes`);
  const [read, set_read] = useState<Record<string, Line[]>>({}); // by file id
  const [failed, set_failed] = useState("");

  const suppliers = (rfq.invitations ?? []).map((company) => {
    const own = (files ?? []).filter((f) => f.company_id === company.company_id).sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));
    const quote = (quotes ?? []).filter((q) => q.company_id === company.company_id).sort((a, b) => b.version - a.version)[0];
    return { ...company, latest: own[0], file: own.find((f) => f.status === "done"), quote };
  });

  // files is a new list after every refresh, so corrections by a colleague show up too
  useEffect(() => {
    for (const { file } of suppliers) {
      if (!file) continue;
      api<{ lines: Line[] }>(`/files/${file._id}/extraction`).then(
        ({ lines }) => set_read((all) => ({ ...all, [file._id]: lines })),
        (e: Error) => set_failed(e.message),
      );
    }
  }, [files]);

  async function correct(file_id: string, row: number, field: string, value: number | string) {
    set_failed("");
    try {
      const { lines } = await api<{ lines: Line[] }>(`/files/${file_id}/corrections`, { method: "PUT", body: { line: row, field, value } });
      set_read((all) => ({ ...all, [file_id]: lines }));
    } catch (e) {
      set_failed((e as Error).message);
      throw e;
    }
  }

  const columns = suppliers.flatMap((s) => {
    const lines = (s.file && read[s.file._id]) || [];
    return (lines.length ? lines : [undefined]).map((line, row) => ({ ...s, line, row, rows: lines.length }));
  });

  const prices = suppliers.flatMap((s) => (s.quote ? [s.quote.lines[0].total_unit_price] : []));
  const lowest = prices.length > 1 ? Math.min(...prices) : undefined;

  return (
    <Card padding={5}>
      <VStack gap={3}>
        <Heading level={2}>Comparison</Heading>
        <Text type="supporting">
          Figures from each supplier's latest processed workbook. Highlighted ones need checking
          {can_correct ? ": click a figure to correct it." : "."}
        </Text>
        {(failed || error) && <Banner status="error" title={failed || error} />}
        <div className="compare">
          <table>
            <thead>
              <tr>
                <th />
                {columns.map((c) => (
                  <th key={`${c.company_id}:${c.row}`}>
                    {c.name}
                    {c.rows > 1 && ` (row ${c.row + 1})`}
                    <small>
                      {!c.latest ? "No file yet" : c.latest === c.file ? c.file.original_name : c.latest.status === "failed" ? "Latest file failed" : "Latest file is processing"}
                    </small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>Quoted unit price ({rfq.currency})</th>
                {columns.map((c) => (
                  <td key={`${c.company_id}:${c.row}`}>
                    {c.quote ? c.quote.lines[0].total_unit_price.toFixed(2) : "No quote"}
                    {c.quote && c.quote.lines[0].total_unit_price === lowest && <small className="lowest">Lowest quote</small>}
                  </td>
                ))}
              </tr>
              {fields.map(([field, label]) => (
                <tr key={field}>
                  <th>{label}</th>
                  {columns.map((c) =>
                    c.line ? (
                      <Figure
                        key={`${c.file!._id}:${c.row}`}
                        cell={c.line[field]}
                        field={field}
                        label={`${label}, ${c.name}${c.rows > 1 ? ` row ${c.row + 1}` : ""}`}
                        reasons={doubts(c.line, field, rfq.currency)}
                        save={can_correct ? (value) => correct(c.file!._id, c.row, field, value) : undefined}
                      />
                    ) : (
                      <td key={`${c.company_id}:none`}>–</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </VStack>
    </Card>
  );
}
