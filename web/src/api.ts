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
