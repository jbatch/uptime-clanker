import {
  loginResponseSchema,
  type CreateMonitorRequest,
  type LoginRequest,
  type LoginResponse,
  type Monitor,
  type PublicUser
} from "@uptime-clanker/shared";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000";

async function request<T>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("content-type", "application/json");

  if (options.token) {
    headers.set("authorization", `Bearer ${options.token}`);
  }

  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers
  });
  const body = (await response.json()) as unknown;

  if (!response.ok) {
    const message =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "object" &&
      body.error !== null &&
      "message" in body.error &&
      typeof body.error.message === "string"
        ? body.error.message
        : "Request failed";
    throw new Error(message);
  }

  return body as T;
}

export async function login(input: LoginRequest): Promise<LoginResponse> {
  const response = await request<unknown>("/auth/login", {
    method: "POST",
    body: JSON.stringify(input)
  });
  return loginResponseSchema.parse(response);
}

export async function getMe(token: string): Promise<PublicUser> {
  const response = await request<{ user: PublicUser }>("/auth/me", { token });
  return response.user;
}

export async function listMonitors(token: string): Promise<Monitor[]> {
  const response = await request<{ monitors: Monitor[] }>("/monitors", {
    token
  });
  return response.monitors;
}

export async function createMonitor(
  token: string,
  input: CreateMonitorRequest
): Promise<Monitor> {
  const response = await request<{ monitor: Monitor }>("/monitors", {
    method: "POST",
    token,
    body: JSON.stringify(input)
  });
  return response.monitor;
}
