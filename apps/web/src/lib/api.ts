import {
  loginResponseSchema,
  monitorDetailResponseSchema,
  monitorChecksResponseSchema,
  notificationDeliveriesResponseSchema,
  notificationSettingsResponseSchema,
  userListResponseSchema,
  type AdminDiagnostics,
  type CreateMonitorRequest,
  type Incident,
  type CreateUserRequest,
  type LoginRequest,
  type LoginResponse,
  type Monitor,
  type MonitorCheck,
  type MonitorDetailResponse,
  type NotificationDelivery,
  type NotificationChannel,
  type NotificationSettings,
  type PublicUser,
  type UpdateIncidentRequest,
  type UpdateMonitorRequest,
  type UpdateNotificationSettingsRequest,
  type UpdateUserDisabledRequest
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

export async function updateMonitor(
  token: string,
  monitorId: string,
  input: UpdateMonitorRequest
): Promise<Monitor> {
  const response = await request<{ monitor: Monitor }>(
    `/monitors/${monitorId}`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify(input)
    }
  );
  return response.monitor;
}

export async function deleteMonitor(
  token: string,
  monitorId: string
): Promise<void> {
  await fetch(`${apiBaseUrl}/monitors/${monitorId}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` }
  }).then((response) => {
    if (!response.ok) {
      throw new Error("Could not delete monitor");
    }
  });
}

export async function listMonitorChecks(
  token: string,
  monitorId: string
): Promise<MonitorCheck[]> {
  const response = await request<unknown>(`/monitors/${monitorId}/checks`, {
    token
  });
  return monitorChecksResponseSchema.parse(response).checks;
}

export async function getMonitorDetail(
  token: string,
  monitorId: string
): Promise<MonitorDetailResponse> {
  const response = await request<unknown>(`/monitors/${monitorId}`, {
    token
  });
  return monitorDetailResponseSchema.parse(response);
}

export async function listIncidents(token: string): Promise<Incident[]> {
  const response = await request<{ incidents: Incident[] }>("/incidents", {
    token
  });
  return response.incidents;
}

export async function updateIncident(
  token: string,
  incidentId: string,
  input: UpdateIncidentRequest
): Promise<Incident> {
  const response = await request<{ incident: Incident }>(
    `/incidents/${incidentId}`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify(input)
    }
  );
  return response.incident;
}

export async function getNotificationSettings(
  token: string
): Promise<NotificationSettings> {
  const response = await request<unknown>("/notification-settings", { token });
  return notificationSettingsResponseSchema.parse(response).settings;
}

export async function updateNotificationSettings(
  token: string,
  input: UpdateNotificationSettingsRequest
): Promise<NotificationSettings> {
  const response = await request<unknown>("/notification-settings", {
    method: "PUT",
    token,
    body: JSON.stringify(input)
  });
  return notificationSettingsResponseSchema.parse(response).settings;
}

export async function listNotificationDeliveries(
  token: string
): Promise<NotificationDelivery[]> {
  const response = await request<unknown>("/notification-deliveries", {
    token
  });
  return notificationDeliveriesResponseSchema.parse(response).deliveries;
}

export async function sendTestNotification(
  token: string,
  channel: NotificationChannel
): Promise<NotificationDelivery> {
  const response = await request<{ delivery: NotificationDelivery }>(
    "/notification-settings/test",
    {
      method: "POST",
      token,
      body: JSON.stringify({ channel })
    }
  );
  return response.delivery;
}

export async function getAdminDiagnostics(
  token: string
): Promise<AdminDiagnostics> {
  const response = await request<{ diagnostics: AdminDiagnostics }>(
    "/admin/diagnostics",
    {
      token
    }
  );
  return response.diagnostics;
}

export async function listUsers(token: string): Promise<PublicUser[]> {
  const response = await request<unknown>("/admin/users", { token });
  return userListResponseSchema.parse(response).users;
}

export async function createUser(
  token: string,
  input: CreateUserRequest
): Promise<PublicUser> {
  const response = await request<{ user: PublicUser }>("/admin/users", {
    method: "POST",
    token,
    body: JSON.stringify(input)
  });
  return response.user;
}

export async function setUserDisabled(
  token: string,
  userId: string,
  input: UpdateUserDisabledRequest
): Promise<PublicUser> {
  const response = await request<{ user: PublicUser }>(
    `/admin/users/${userId}/disabled`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify(input)
    }
  );
  return response.user;
}
