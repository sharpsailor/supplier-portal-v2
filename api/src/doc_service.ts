// The only code that talks to the Python document service.

export type Lines = Record<string, { value: string | number | null; confidence: number; reasons: string[] }>[];

/** The file itself is bad: trying again would give the same answer. */
export class Unreadable extends Error {}

export interface DocService {
  healthy(): Promise<boolean>;
  extract(content: Buffer, currency: string, part_number: string): Promise<{ lines: Lines }>;
}

const url = () => process.env.DOC_SERVICE_URL ?? "http://docs:8000";

export const doc_service: DocService = {
  async healthy() {
    try {
      return (await fetch(`${url()}/health`, { signal: AbortSignal.timeout(2000) })).ok;
    } catch {
      return false;
    }
  },
  async extract(content, currency, part_number) {
    const res = await fetch(`${url()}/extract?${new URLSearchParams({ currency, part_number })}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: new Uint8Array(content),
      signal: AbortSignal.timeout(60_000),
    });
    if (res.status === 422 || res.status === 413) throw new Unreadable(((await res.json()) as { detail: string }).detail);
    if (!res.ok) throw new Error(`document service answered ${res.status}`);
    return (await res.json()) as { lines: Lines };
  },
};
