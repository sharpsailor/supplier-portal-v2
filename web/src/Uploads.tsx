import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { FileInput } from "@astryxdesign/core/FileInput";
import { Heading } from "@astryxdesign/core/Heading";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useEffect, useState } from "react";
import { download, listen, upload } from "./api";
import { format_date } from "./rfq";

type Upload = {
  _id: string;
  company_id: string;
  original_name: string;
  uploaded_at: string;
  status: "received" | "processing" | "done" | "failed";
  delayed?: boolean;
  error?: string;
};

const badges = {
  received: ["info", "Received"],
  processing: ["warning", "Processing"],
  done: ["success", "Processed"],
  failed: ["error", "Failed"],
} as const;

export function Uploads({ rfq_id, can_upload, company_name }: { rfq_id: string; can_upload: boolean; company_name?: (id: string) => string }) {
  const [files, set_files] = useState<Upload[]>();
  const [live, set_live] = useState(true);
  const [sent, set_sent] = useState<number>(); // percent, while a file is going up
  const [error, set_error] = useState("");

  // the server pushes the list each time it changes
  useEffect(() => listen<Upload[]>(`/rfqs/${rfq_id}/files/events`, set_files, set_live), [rfq_id]);

  async function send(file: File) {
    set_sent(0);
    set_error("");
    await upload(`/rfqs/${rfq_id}/files`, file, set_sent).catch((e: Error) => set_error(e.message));
    set_sent(undefined);
  }

  const columns: TableColumn<Upload>[] = [
    ...(company_name ? [{ key: "company_id", header: "Supplier", renderCell: (f: Upload) => company_name(f.company_id) }] : []),
    { key: "original_name", header: "File" },
    { key: "uploaded_at", header: "Uploaded", renderCell: (f) => format_date(f.uploaded_at) },
    {
      key: "status",
      header: "Status",
      renderCell: (f) => (
        <VStack gap={1} hAlign="start">
          <Badge variant={badges[f.status][0]} label={badges[f.status][1]} />
          {f.delayed && <Text type="supporting">Your file is safe. Processing is delayed.</Text>}
          {f.error && <Text type="supporting">{f.error}</Text>}
        </VStack>
      ),
    },
    {
      key: "download",
      header: "",
      renderCell: (f) => (
        <Button size="sm" label="Download" clickAction={() => download(`/files/${f._id}`, f.original_name).catch((e: Error) => set_error(e.message))} />
      ),
    },
  ];

  return (
    <Card padding={5}>
      <VStack gap={3}>
        <Heading level={2}>Cost breakdown workbooks</Heading>
        {can_upload && (
          <FileInput
            label="Upload an Excel workbook"
            description="The upload starts as soon as you choose the file. .xlsx, up to 30 MB."
            accept=".xlsx"
            maxSize={30 * 1024 * 1024}
            isLoading={sent !== undefined}
            value={null}
            onChange={(file) => file && !Array.isArray(file) && send(file)}
          />
        )}
        {sent !== undefined && <ProgressBar label={sent < 100 ? `Uploading: ${sent}%` : "Saving the file…"} value={sent} max={100} />}
        {error && <Banner status="error" title={error} />}
        {!live && <Banner status="warning" title="Live updates lost. Reconnecting…" />}
        {files && (files.length ? <Table data={files} idKey="_id" columns={columns} /> : <Text color="secondary">No files yet.</Text>)}
      </VStack>
    </Card>
  );
}
