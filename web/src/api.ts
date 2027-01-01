// The only place the web app calls the API.

export type Role = "buyer" | "manager" | "supplier";
export type User = { name: string; role: Role; company_id?: string };

// per tab, so a buyer and a supplier can be signed in side by side
const key = "portal_token";
export const has_token = () => sessionStorage.getItem(key) !== null;
export const sign_out = () => sessionStorage.removeItem(key);

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = sessionStorage.getItem(key);
  const res = await fetch(`/api${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(init.body !== undefined && { "Content-Type": "application/json" }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  }).catch(() => {
    throw new ApiError(0, "The server cannot be reached");
  });
  const data = await res.json().catch(() => ({}));
  // an expired sign-in goes back to the sign-in page
  if (res.status === 401 && token) {
    sign_out();
    location.reload();
  }
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Something went wrong");
  return data as T;
}

export async function sign_in(email: string, password: string, role: Role): Promise<User> {
  const { token, user } = await api<{ token: string; user: User }>("/auth/login", {
    method: "POST",
    body: { email, password, role },
  });
  sessionStorage.setItem(key, token);
  return user;
}

const auth_header = (): Record<string, string> => ({ Authorization: `Bearer ${sessionStorage.getItem(key)}` });

/** The body is the file itself. XMLHttpRequest, because fetch cannot report how much has been sent. */
export function upload(path: string, file: File, on_progress: (percent: number) => void) {
  return new Promise<void>((done, failed) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/api${path}?name=${encodeURIComponent(file.name)}`);
    for (const [name, value] of Object.entries(auth_header())) request.setRequestHeader(name, value);
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.upload.onprogress = (e) => e.lengthComputable && on_progress(Math.round((e.loaded / e.total) * 100));
    request.onerror = () => failed(new ApiError(0, "The upload did not reach the server. Try again."));
    request.onload = () => {
      if (request.status < 300) return done();
      let message = "The upload was refused";
      try {
        message = JSON.parse(request.responseText).error ?? message;
      } catch {
        // not JSON, such as a proxy's error page
      }
      failed(new ApiError(request.status, message));
    };
    request.send(file);
  });
}

/** Files are only served to a signed-in user, so they cannot be a plain link. */
export async function download(path: string, name: string) {
  const res = await fetch(`/api${path}`, { headers: auth_header() });
  if (!res.ok) throw new ApiError(res.status, "The file could not be downloaded");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await res.blob());
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

/**
 * Server-Sent Events, read with fetch because EventSource cannot send the sign-in.
 * Reconnects by itself until the returned function is called.
 */
export function listen<T>(path: string, on_data: (data: T) => void, on_connected: (live: boolean) => void) {
  const stop = new AbortController();
  (async () => {
    while (!stop.signal.aborted) {
      try {
        const res = await fetch(`/api${path}`, { headers: auth_header(), signal: stop.signal });
        if (res.status === 401) {
          sign_out();
          return location.reload();
        }
        if (!res.ok || !res.body) throw new Error();
        on_connected(true);
        let text = "";
        for await (const chunk of res.body.pipeThrough(new TextDecoderStream()) as unknown as AsyncIterable<string>) {
          text += chunk;
          const events = text.split("\n\n");
          text = events.pop()!; // the last part may still be arriving
          for (const event of events) {
            const data = event.split("\n").find((line) => line.startsWith("data: "));
            if (data) on_data(JSON.parse(data.slice(6)));
          }
        }
      } catch {
        // dropped: try again below
      }
      if (stop.signal.aborted) return;
      on_connected(false);
      await new Promise((done) => setTimeout(done, 3000));
    }
  })();
  return () => stop.abort();
}

/** A large file, with how much of it has arrived, from 0 to 100. */
export async function fetch_bytes(path: string, on_progress: (percent: number) => void, signal: AbortSignal) {
  const res = await fetch(`/api${path}`, { headers: auth_header(), signal });
  if (!res.ok || !res.body) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error ?? "The download failed");
  const total = Number(res.headers.get("X-File-Size"));
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array<ArrayBuffer>>) {
    chunks.push(chunk);
    received += chunk.length;
    if (total) on_progress(Math.min(100, Math.round((received / total) * 100)));
  }
  return new Blob(chunks).arrayBuffer();
}
