import type {
  AdminDiagnostics,
  CreateMonitorRequest,
  CreateUserRequest,
  Incident,
  Monitor,
  MonitorCheck,
  MonitorDetailResponse,
  NotificationChannel,
  NotificationDelivery,
  NotificationSettings,
  PublicUser
} from "@uptime-clanker/shared";
import {
  Activity,
  Bell,
  FileText,
  LogOut,
  Plus,
  ShieldCheck,
  UserCog,
  Users
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

import { Button } from "./components/Button.js";
import { Card } from "./components/Card.js";
import {
  createMonitor,
  createUser,
  deleteMonitor,
  getAdminDiagnostics,
  getMonitorDetail,
  getMe,
  getNotificationSettings,
  listNotificationDeliveries,
  listMonitorChecks,
  listMonitors,
  listUsers,
  login,
  sendTestNotification,
  setUserDisabled,
  updateMonitor,
  updateNotificationSettings
} from "./lib/api.js";

const tokenStorageKey = "uptime-clanker-token";

function formatDateTime(value: string | null) {
  return value ? new Date(value).toLocaleString() : "Not recorded";
}

function formatPercent(value: number) {
  return `${value.toFixed(1)}%`;
}

function formatDuration(seconds: number | null) {
  if (seconds === null) {
    return "In progress";
  }

  if (seconds < 60) {
    return `${seconds}s`;
  }

  if (seconds < 3600) {
    return `${Math.round(seconds / 60)}m`;
  }

  return `${Math.round(seconds / 3600)}h`;
}

function ResponseTimeChart({ checks }: { checks: MonitorCheck[] }) {
  const recent = [...checks].reverse().slice(-24);
  const max = Math.max(
    1,
    ...recent.map((check) => check.responseTimeMs ?? 0)
  );
  const points = recent
    .map((check, index) => {
      const x = recent.length <= 1 ? 0 : (index / (recent.length - 1)) * 100;
      const y = 100 - ((check.responseTimeMs ?? 0) / max) * 90;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <div className="rounded-md border border-line bg-panel p-3">
      <svg
        aria-label="Recent response time chart"
        className="h-32 w-full"
        preserveAspectRatio="none"
        role="img"
        viewBox="0 0 100 100"
      >
        <polyline
          fill="none"
          points={points}
          stroke="#047857"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="3"
        />
        {recent.map((check, index) => {
          const x = recent.length <= 1 ? 0 : (index / (recent.length - 1)) * 100;
          const y = 100 - ((check.responseTimeMs ?? 0) / max) * 90;
          return (
            <circle
              cx={x}
              cy={y}
              fill={check.ok ? "#047857" : "#b91c1c"}
              key={check.id}
              r="2.5"
            />
          );
        })}
      </svg>
    </div>
  );
}

export function App() {
  const [token, setToken] = useState(() =>
    localStorage.getItem(tokenStorageKey)
  );
  const [user, setUser] = useState<PublicUser | null>(null);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [notificationSettings, setNotificationSettings] =
    useState<NotificationSettings | null>(null);
  const [notificationDeliveries, setNotificationDeliveries] = useState<
    NotificationDelivery[]
  >([]);
  const [adminDiagnostics, setAdminDiagnostics] =
    useState<AdminDiagnostics | null>(null);
  const [editingMonitor, setEditingMonitor] = useState<Monitor | null>(null);
  const [selectedMonitorId, setSelectedMonitorId] = useState<string | null>(
    null
  );
  const [selectedChecks, setSelectedChecks] = useState<MonitorCheck[]>([]);
  const [selectedDetail, setSelectedDetail] =
    useState<MonitorDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function refresh(currentToken = token) {
    if (!currentToken) {
      return;
    }

    const [nextUser, nextMonitors, nextNotificationSettings, nextDeliveries] =
      await Promise.all([
      getMe(currentToken),
      listMonitors(currentToken),
      getNotificationSettings(currentToken),
      listNotificationDeliveries(currentToken)
    ]);
    const [nextUsers, nextDiagnostics] =
      nextUser.role === "admin"
        ? await Promise.all([
            listUsers(currentToken),
            getAdminDiagnostics(currentToken)
          ])
        : [[], null];

    setUser(nextUser);
    setUsers(nextUsers);
    setMonitors(nextMonitors);
    setNotificationSettings(nextNotificationSettings);
    setNotificationDeliveries(nextDeliveries);
    setAdminDiagnostics(nextDiagnostics);
  }

  useEffect(() => {
    refresh().catch(() => {
      localStorage.removeItem(tokenStorageKey);
      setToken(null);
      setUser(null);
      setUsers([]);
      setMonitors([]);
      setNotificationSettings(null);
      setNotificationDeliveries([]);
      setAdminDiagnostics(null);
    });
  }, []);

  useEffect(() => {
    if (!token || !selectedMonitorId) {
      setSelectedChecks([]);
      setSelectedDetail(null);
      return;
    }

    Promise.all([
      listMonitorChecks(token, selectedMonitorId),
      getMonitorDetail(token, selectedMonitorId)
    ])
      .then(([checks, detail]) => {
        setSelectedChecks(checks);
        setSelectedDetail(detail);
      })
      .catch(() => {
        setSelectedChecks([]);
        setSelectedDetail(null);
      });
  }, [selectedMonitorId, token, monitors]);

  const statusCounts = useMemo(
    () =>
      monitors.reduce(
        (counts, monitor) => ({
          ...counts,
          [monitor.status]: counts[monitor.status] + 1
        }),
        { unknown: 0, up: 0, down: 0, paused: 0 }
      ),
    [monitors]
  );
  const openIncidents = selectedDetail?.incidents.filter(
    (incident) => incident.status === "open"
  );
  const userNamesById = useMemo(
    () => new Map(users.map((managedUser) => [managedUser.id, managedUser])),
    [users]
  );

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const formData = new FormData(event.currentTarget);

    try {
      const response = await login({
        email: String(formData.get("email")),
        password: String(formData.get("password"))
      });
      localStorage.setItem(tokenStorageKey, response.token);
      setToken(response.token);
      setUser(response.user);
      await refresh(response.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveMonitor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token) {
      return;
    }

    const form = event.currentTarget;
    setLoading(true);
    setError(null);

    const formData = new FormData(form);
    const input: CreateMonitorRequest = {
      name: String(formData.get("name")),
      url: String(formData.get("url")),
      intervalSeconds: Number(
        formData.get("intervalSeconds")
      ) as CreateMonitorRequest["intervalSeconds"],
      timeoutSeconds: 10,
      failureThreshold: 2,
      recoveryThreshold: 2
    };

    try {
      if (editingMonitor) {
        await updateMonitor(token, editingMonitor.id, input);
        setEditingMonitor(null);
      } else {
        await createMonitor(token, input);
      }
      form.reset();
      await refresh(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save monitor");
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleMonitor(monitor: Monitor) {
    if (!token) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await updateMonitor(token, monitor.id, { enabled: !monitor.enabled });
      await refresh(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update monitor");
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteMonitor(monitor: Monitor) {
    if (!token) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await deleteMonitor(token, monitor.id);
      if (selectedMonitorId === monitor.id) {
        setSelectedMonitorId(null);
      }
      if (editingMonitor?.id === monitor.id) {
        setEditingMonitor(null);
      }
      await refresh(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete monitor");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token) {
      return;
    }

    const form = event.currentTarget;
    setLoading(true);
    setError(null);

    const formData = new FormData(form);
    const input: CreateUserRequest = {
      email: String(formData.get("email")),
      name: String(formData.get("name")),
      password: String(formData.get("password")),
      role: String(formData.get("role")) === "admin" ? "admin" : "user"
    };

    try {
      await createUser(token, input);
      form.reset();
      await refresh(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create user");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveNotificationSettings(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!token) {
      return;
    }

    const form = event.currentTarget;
    setLoading(true);
    setError(null);

    const formData = new FormData(form);

    try {
      await updateNotificationSettings(token, {
        emailEnabled: formData.get("emailEnabled") === "on",
        slackEnabled: formData.get("slackEnabled") === "on",
        signalEnabled: formData.get("signalEnabled") === "on",
        emailAddress: String(formData.get("emailAddress") || "") || null,
        slackWebhookUrl: String(formData.get("slackWebhookUrl") || "") || null,
        signalRecipient: String(formData.get("signalRecipient") || "") || null
      });
      await refresh(token);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save notifications"
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSendTestNotification(channel: NotificationChannel) {
    if (!token) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await sendTestNotification(token, channel);
      setNotificationDeliveries(await listNotificationDeliveries(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send test");
    } finally {
      setLoading(false);
    }
  }

  async function handleSetUserDisabled(targetUser: PublicUser) {
    if (!token) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await setUserDisabled(token, targetUser.id, {
        disabled: !targetUser.disabled
      });
      await refresh(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update user");
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem(tokenStorageKey);
    setToken(null);
    setUser(null);
    setUsers([]);
    setMonitors([]);
    setNotificationSettings(null);
    setNotificationDeliveries([]);
    setAdminDiagnostics(null);
    setEditingMonitor(null);
    setSelectedMonitorId(null);
    setSelectedChecks([]);
    setSelectedDetail(null);
  }

  if (!token || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <Card className="w-full max-w-sm">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-md bg-emerald-800 text-white">
              <ShieldCheck size={21} aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">Uptime Clanker</h1>
              <p className="text-sm text-slate-600">
                Private monitor dashboard
              </p>
            </div>
          </div>
          <form className="space-y-4" onSubmit={handleLogin}>
            <label className="block">
              <span className="text-sm font-medium">Email</span>
              <input
                className="mt-1 h-10 w-full rounded-md border border-line px-3"
                name="email"
                type="email"
                autoComplete="email"
                required
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Password</span>
              <input
                className="mt-1 h-10 w-full rounded-md border border-line px-3"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            {error && <p className="text-sm text-red-700">{error}</p>}
            <Button className="w-full" disabled={loading} type="submit">
              Log in
            </Button>
          </form>
        </Card>
      </main>
    );
  }

  return (
    <main className="min-h-screen">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-md bg-emerald-800 text-white">
              <Activity size={21} aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">Uptime Clanker</h1>
              <p className="text-sm text-slate-600">{user.email}</p>
            </div>
          </div>
          <Button variant="secondary" onClick={handleLogout}>
            <LogOut className="mr-2" size={16} aria-hidden="true" />
            Log out
          </Button>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-6 py-6 lg:grid-cols-[1fr_360px]">
        <section className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-4">
            {(["up", "down", "unknown", "paused"] as const).map((status) => (
              <Card key={status}>
                <p className="text-sm capitalize text-slate-600">{status}</p>
                <p className="mt-2 text-3xl font-semibold">
                  {statusCounts[status]}
                </p>
              </Card>
            ))}
          </div>

          <Card>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Monitors</h2>
                <p className="text-sm text-slate-600">
                  HTTPS checks returning HTTP 200.
                </p>
              </div>
            </div>
            <div className="overflow-hidden rounded-md border border-line">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-panel text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Interval</th>
                    <th className="px-4 py-3 font-medium">Last response</th>
                    <th className="px-4 py-3 font-medium">Last checked</th>
                    <th className="px-4 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {monitors.map((monitor) => (
                    <tr className="border-t border-line" key={monitor.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium">{monitor.name}</p>
                        <p className="text-slate-600">{monitor.url}</p>
                        {user.role === "admin" && (
                          <p className="text-slate-600">
                            Owner:{" "}
                            {userNamesById.get(monitor.ownerUserId)?.email ??
                              monitor.ownerUserId}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 capitalize">{monitor.status}</td>
                      <td className="px-4 py-3">
                        {monitor.intervalSeconds / 60} min
                      </td>
                      <td className="px-4 py-3">
                        {monitor.lastResponseTimeMs
                          ? `${monitor.lastResponseTimeMs} ms`
                          : "n/a"}
                      </td>
                      <td className="px-4 py-3">
                        {formatDateTime(monitor.lastCheckedAt)}
                        {monitor.lastError && (
                          <p className="mt-1 text-red-700">
                            {monitor.lastError}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            onClick={() => {
                              setEditingMonitor(monitor);
                              setSelectedMonitorId(monitor.id);
                            }}
                            type="button"
                            variant="secondary"
                          >
                            Edit
                          </Button>
                          <Button
                            disabled={loading}
                            onClick={() => handleToggleMonitor(monitor)}
                            type="button"
                            variant="secondary"
                          >
                            {monitor.enabled ? "Pause" : "Resume"}
                          </Button>
                          <Button
                            onClick={() => setSelectedMonitorId(monitor.id)}
                            type="button"
                            variant="secondary"
                          >
                            View
                          </Button>
                          <Button
                            disabled={loading}
                            onClick={() => handleDeleteMonitor(monitor)}
                            type="button"
                            variant="secondary"
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {monitors.length === 0 && (
                    <tr>
                      <td
                        className="px-4 py-8 text-center text-slate-600"
                        colSpan={6}
                      >
                        No monitors yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </section>

        <aside className="space-y-6">
          <Card>
            <div className="mb-4 flex items-center gap-2">
              <UserCog size={18} aria-hidden="true" />
              <h2 className="text-lg font-semibold">Account</h2>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-600">Name</span>
                <span className="font-medium">{user.name}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-600">Role</span>
                <span className="font-medium capitalize">{user.role}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-600">Status</span>
                <span className="font-medium">
                  {user.disabled ? "Disabled" : "Active"}
                </span>
              </div>
            </div>
          </Card>

          {notificationSettings && (
            <Card>
              <div className="mb-4 flex items-center gap-2">
                <Bell size={18} aria-hidden="true" />
                <h2 className="text-lg font-semibold">Notifications</h2>
              </div>
              <form
                className="space-y-4"
                onSubmit={handleSaveNotificationSettings}
              >
                <label className="flex items-center gap-3 text-sm">
                  <input
                    defaultChecked={notificationSettings.emailEnabled}
                    name="emailEnabled"
                    type="checkbox"
                  />
                  Email alerts
                </label>
                <input
                  className="h-10 w-full rounded-md border border-line px-3 text-sm"
                  defaultValue={notificationSettings.emailAddress ?? user.email}
                  name="emailAddress"
                  placeholder="alerts@example.com"
                  type="email"
                />
                <Button
                  className="w-full"
                  disabled={loading}
                  onClick={() => handleSendTestNotification("email")}
                  type="button"
                  variant="secondary"
                >
                  Send email test
                </Button>

                <label className="flex items-center gap-3 text-sm">
                  <input
                    defaultChecked={notificationSettings.slackEnabled}
                    name="slackEnabled"
                    type="checkbox"
                  />
                  Slack alerts
                </label>
                <input
                  className="h-10 w-full rounded-md border border-line px-3 text-sm"
                  defaultValue={notificationSettings.slackWebhookUrl ?? ""}
                  name="slackWebhookUrl"
                  placeholder="https://hooks.slack.com/services/..."
                  type="url"
                />
                <Button
                  className="w-full"
                  disabled={loading}
                  onClick={() => handleSendTestNotification("slack")}
                  type="button"
                  variant="secondary"
                >
                  Send Slack test
                </Button>

                <label className="flex items-center gap-3 text-sm">
                  <input
                    defaultChecked={notificationSettings.signalEnabled}
                    name="signalEnabled"
                    type="checkbox"
                  />
                  Signal alerts
                </label>
                <input
                  className="h-10 w-full rounded-md border border-line px-3 text-sm"
                  defaultValue={notificationSettings.signalRecipient ?? ""}
                  name="signalRecipient"
                  placeholder="+15551234567"
                />
                <Button
                  className="w-full"
                  disabled={loading}
                  onClick={() => handleSendTestNotification("signal")}
                  type="button"
                  variant="secondary"
                >
                  Send Signal test
                </Button>

                <Button className="w-full" disabled={loading} type="submit">
                  Save notifications
                </Button>
              </form>
            </Card>
          )}

          <Card>
            <div className="mb-4 flex items-center gap-2">
              <Bell size={18} aria-hidden="true" />
              <h2 className="text-lg font-semibold">Delivery log</h2>
            </div>
            <div className="space-y-2 text-sm">
              {notificationDeliveries.slice(0, 6).map((delivery) => (
                <div
                  className="rounded-md border border-line p-3"
                  key={delivery.id}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium capitalize">
                      {delivery.channel}
                    </span>
                    <span className="capitalize text-slate-600">
                      {delivery.status}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">
                    {delivery.eventType.replace("_", " ")} ·{" "}
                    {formatDateTime(delivery.attemptedAt)}
                  </p>
                  {delivery.errorMessage && (
                    <p className="mt-1 text-red-700">
                      {delivery.errorMessage}
                    </p>
                  )}
                </div>
              ))}
              {notificationDeliveries.length === 0 && (
                <p className="text-slate-600">
                  No notification attempts recorded yet.
                </p>
              )}
            </div>
          </Card>

          <Card>
            <div className="mb-4 flex items-center gap-2">
              <Plus size={18} aria-hidden="true" />
              <h2 className="text-lg font-semibold">
                {editingMonitor ? "Edit monitor" : "Add monitor"}
              </h2>
            </div>
            <form
              className="space-y-4"
              key={editingMonitor?.id ?? "new-monitor"}
              onSubmit={handleSaveMonitor}
            >
              <label className="block">
                <span className="text-sm font-medium">Name</span>
                <input
                  className="mt-1 h-10 w-full rounded-md border border-line px-3"
                  defaultValue={editingMonitor?.name}
                  name="name"
                  required
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">HTTPS URL</span>
                <input
                  className="mt-1 h-10 w-full rounded-md border border-line px-3"
                  defaultValue={editingMonitor?.url}
                  name="url"
                  placeholder="https://example.com"
                  required
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">Interval</span>
                <select
                  className="mt-1 h-10 w-full rounded-md border border-line px-3"
                  name="intervalSeconds"
                  defaultValue={String(editingMonitor?.intervalSeconds ?? 300)}
                >
                  <option value="60">1 minute</option>
                  <option value="300">5 minutes</option>
                  <option value="900">15 minutes</option>
                  <option value="1800">30 minutes</option>
                  <option value="3600">60 minutes</option>
                </select>
              </label>
              {error && <p className="text-sm text-red-700">{error}</p>}
              <Button className="w-full" disabled={loading} type="submit">
                {editingMonitor ? "Save monitor" : "Create monitor"}
              </Button>
              {editingMonitor && (
                <Button
                  className="w-full"
                  onClick={() => setEditingMonitor(null)}
                  type="button"
                  variant="secondary"
                >
                  Cancel edit
                </Button>
              )}
            </form>
          </Card>

          {selectedMonitorId && (
            <Card>
              <div className="mb-4 flex items-center gap-2">
                <FileText size={18} aria-hidden="true" />
                <h2 className="text-lg font-semibold">Monitor detail</h2>
              </div>
              {selectedDetail ? (
                <div className="space-y-5 text-sm">
                  <div>
                    <p className="font-medium">{selectedDetail.monitor.name}</p>
                    <p className="break-all text-slate-600">
                      {selectedDetail.monitor.url}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {selectedDetail.metrics.map((metric) => (
                      <div
                        className="rounded-md border border-line p-3"
                        key={metric.window}
                      >
                        <p className="text-slate-600">{metric.window}</p>
                        <p className="text-lg font-semibold">
                          {formatPercent(metric.uptimePercentage)}
                        </p>
                        <p className="text-slate-600">
                          {metric.totalChecks} checks
                        </p>
                      </div>
                    ))}
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <h3 className="font-semibold">Response time</h3>
                      <span className="text-slate-600">
                        {selectedDetail.metrics[0]?.averageResponseTimeMs ??
                          "n/a"}{" "}
                        ms avg
                      </span>
                    </div>
                    <ResponseTimeChart checks={selectedChecks} />
                  </div>

                  <div>
                    <h3 className="mb-2 font-semibold">Open incidents</h3>
                    {openIncidents && openIncidents.length > 0 ? (
                      <div className="space-y-2">
                        {openIncidents.map((incident: Incident) => (
                          <div
                            className="rounded-md border border-red-200 bg-red-50 p-3"
                            key={incident.id}
                          >
                            <p className="font-medium text-red-800">
                              Started {formatDateTime(incident.startedAt)}
                            </p>
                            <p className="mt-1 text-red-700">
                              {incident.failureReason ?? "Monitor is down"}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-slate-600">No open incidents.</p>
                    )}
                  </div>

                  <div>
                    <h3 className="mb-2 font-semibold">Incident history</h3>
                    <div className="space-y-2">
                      {selectedDetail.incidents.slice(0, 5).map((incident) => (
                        <div
                          className="rounded-md border border-line p-3"
                          key={incident.id}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-medium capitalize">
                              {incident.status}
                            </span>
                            <span className="text-slate-600">
                              {formatDuration(incident.durationSeconds)}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-600">
                            {formatDateTime(incident.startedAt)}
                          </p>
                        </div>
                      ))}
                      {selectedDetail.incidents.length === 0 && (
                        <p className="text-slate-600">
                          No incidents recorded yet.
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-2 font-semibold">Recent checks</h3>
                    <div className="space-y-2">
                      {selectedChecks.slice(0, 8).map((check) => (
                        <div
                          className="rounded-md border border-line p-3"
                          key={check.id}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-medium">
                              {check.ok ? "Passed" : "Failed"}
                            </span>
                            <span className="text-slate-600">
                              {formatDateTime(check.checkedAt)}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-600">
                            HTTP {check.statusCode ?? "n/a"} ·{" "}
                            {check.responseTimeMs ?? "n/a"} ms
                          </p>
                          {check.error && (
                            <p className="mt-1 text-red-700">{check.error}</p>
                          )}
                        </div>
                      ))}
                      {selectedChecks.length === 0 && (
                        <p className="text-slate-600">
                          No checks recorded yet.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-600">Loading detail...</p>
              )}
            </Card>
          )}

          {user.role === "admin" && (
            <>
              {adminDiagnostics && (
                <Card>
                  <div className="mb-4 flex items-center gap-2">
                    <Activity size={18} aria-hidden="true" />
                    <h2 className="text-lg font-semibold">Diagnostics</h2>
                  </div>
                  <div className="space-y-2 text-sm">
                    {[
                      ["Version", adminDiagnostics.appVersion],
                      [
                        "Database",
                        adminDiagnostics.databaseReachable
                          ? "reachable"
                          : "unreachable"
                      ],
                      ["Scheduler", adminDiagnostics.schedulerStatus],
                      ["Worker", adminDiagnostics.workerStatus],
                      [
                        "Last check",
                        formatDateTime(adminDiagnostics.lastCompletedCheckAt)
                      ],
                      [
                        "Failed alerts 24h",
                        String(adminDiagnostics.failedNotificationsLast24h)
                      ]
                    ].map(([label, value]) => (
                      <div
                        className="flex items-center justify-between gap-4"
                        key={label}
                      >
                        <span className="text-slate-600">{label}</span>
                        <span className="font-medium">{value}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              <Card>
                <div className="mb-4 flex items-center gap-2">
                  <Users size={18} aria-hidden="true" />
                  <h2 className="text-lg font-semibold">Users</h2>
                </div>
                <form className="mb-5 space-y-4" onSubmit={handleCreateUser}>
                  <label className="block">
                    <span className="text-sm font-medium">Name</span>
                    <input
                      className="mt-1 h-10 w-full rounded-md border border-line px-3"
                      name="name"
                      required
                    />
                  </label>
                  <label className="block">
                    <span className="text-sm font-medium">Email</span>
                    <input
                      className="mt-1 h-10 w-full rounded-md border border-line px-3"
                      name="email"
                      type="email"
                      required
                    />
                  </label>
                  <label className="block">
                    <span className="text-sm font-medium">
                      Temporary password
                    </span>
                    <input
                      className="mt-1 h-10 w-full rounded-md border border-line px-3"
                      name="password"
                      type="password"
                      minLength={12}
                      required
                    />
                  </label>
                  <label className="block">
                    <span className="text-sm font-medium">Role</span>
                    <select
                      className="mt-1 h-10 w-full rounded-md border border-line px-3"
                      name="role"
                      defaultValue="user"
                    >
                      <option value="user">User</option>
                      <option value="admin">Admin</option>
                    </select>
                  </label>
                  <Button className="w-full" disabled={loading} type="submit">
                    Create user
                  </Button>
                </form>

                <div className="space-y-3">
                  {users.map((managedUser) => (
                    <div
                      className="rounded-md border border-line p-3 text-sm"
                      key={managedUser.id}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium">{managedUser.name}</p>
                          <p className="text-slate-600">
                            {managedUser.email}
                          </p>
                          <p className="mt-1 capitalize text-slate-600">
                            {managedUser.role} ·{" "}
                            {managedUser.disabled ? "disabled" : "active"}
                          </p>
                        </div>
                        <Button
                          disabled={loading || managedUser.id === user.id}
                          onClick={() => handleSetUserDisabled(managedUser)}
                          type="button"
                          variant="secondary"
                        >
                          {managedUser.disabled ? "Enable" : "Disable"}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
