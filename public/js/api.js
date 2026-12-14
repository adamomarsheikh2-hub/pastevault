export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, { method = "GET", body, signal } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ApiError(0, "network", "Couldn’t reach the vault. Check your connection and try again.");
  }

  if (response.status === 204) return null;

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const error = payload?.error;
    throw new ApiError(
      response.status,
      error?.code || "request_failed",
      error?.message || "Something went wrong. Please try again.",
      error?.details ?? null,
    );
  }
  return payload;
}

export const api = {
  me: () => request("/api/auth/me"),
  signup: (input) => request("/api/auth/signup", { method: "POST", body: input }),
  login: (input) => request("/api/auth/login", { method: "POST", body: input }),
  logout: () => request("/api/auth/logout", { method: "POST" }),

  listSnippets: ({ q = "", visibility = "all", limit = 50, offset = 0 } = {}) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (visibility && visibility !== "all") params.set("visibility", visibility);
    if (limit) params.set("limit", String(limit));
    if (offset) params.set("offset", String(offset));
    const query = params.toString();
    return request(`/api/snippets${query ? `?${query}` : ""}`);
  },
  createSnippet: (input) => request("/api/snippets", { method: "POST", body: input }),
  getSnippet: (slug, options = {}) => request(`/api/snippets/${encodeURIComponent(slug)}`, options),
  deleteSnippet: (id) => request(`/api/snippets/${encodeURIComponent(id)}`, { method: "DELETE" }),
};
