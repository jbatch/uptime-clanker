import { z } from "zod";

export const userRoleSchema = z.enum(["admin", "user"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export const publicUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string().min(1),
  role: userRoleSchema,
  disabled: z.boolean(),
  createdAt: z.string().datetime()
});
export type PublicUser = z.infer<typeof publicUserSchema>;

export const loginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const loginResponseSchema = z.object({
  token: z.string().min(1),
  user: publicUserSchema
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const createUserRequestSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  password: z.string().min(12),
  role: userRoleSchema.default("user")
});
export type CreateUserRequest = z.infer<typeof createUserRequestSchema>;

export const updateUserDisabledRequestSchema = z.object({
  disabled: z.boolean()
});
export type UpdateUserDisabledRequest = z.infer<
  typeof updateUserDisabledRequestSchema
>;

export const userListResponseSchema = z.object({
  users: z.array(publicUserSchema)
});
export type UserListResponse = z.infer<typeof userListResponseSchema>;

export const monitorStatusSchema = z.enum(["unknown", "up", "down", "paused"]);
export type MonitorStatus = z.infer<typeof monitorStatusSchema>;

export const monitorIntervalSecondsSchema = z.union([
  z.literal(60),
  z.literal(300),
  z.literal(900),
  z.literal(1800),
  z.literal(3600)
]);
export type MonitorIntervalSeconds = z.infer<
  typeof monitorIntervalSecondsSchema
>;

export const createMonitorRequestSchema = z.object({
  name: z.string().min(1).max(120),
  url: z.string().url().startsWith("https://"),
  intervalSeconds: monitorIntervalSecondsSchema.default(300),
  timeoutSeconds: z.number().int().min(1).max(60).default(10),
  failureThreshold: z.number().int().min(1).max(10).default(2),
  recoveryThreshold: z.number().int().min(1).max(10).default(2)
});
export type CreateMonitorRequest = z.infer<typeof createMonitorRequestSchema>;

export const updateMonitorRequestSchema = createMonitorRequestSchema
  .extend({
    enabled: z.boolean()
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one monitor field must be provided"
  });
export type UpdateMonitorRequest = z.infer<typeof updateMonitorRequestSchema>;

export const monitorSchema = z.object({
  id: z.string().uuid(),
  ownerUserId: z.string().uuid(),
  name: z.string(),
  url: z.string().url(),
  intervalSeconds: monitorIntervalSecondsSchema,
  timeoutSeconds: z.number().int(),
  failureThreshold: z.number().int(),
  recoveryThreshold: z.number().int(),
  status: monitorStatusSchema,
  enabled: z.boolean(),
  consecutiveSuccesses: z.number().int(),
  consecutiveFailures: z.number().int(),
  lastCheckedAt: z.string().datetime().nullable(),
  lastStatusCode: z.number().int().nullable(),
  lastResponseTimeMs: z.number().int().nullable(),
  lastError: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});
export type Monitor = z.infer<typeof monitorSchema>;

export const monitorCheckSchema = z.object({
  id: z.string().uuid(),
  monitorId: z.string().uuid(),
  checkedAt: z.string().datetime(),
  ok: z.boolean(),
  statusCode: z.number().int().nullable(),
  responseTimeMs: z.number().int().nullable(),
  error: z.string().nullable()
});
export type MonitorCheck = z.infer<typeof monitorCheckSchema>;

export const monitorChecksResponseSchema = z.object({
  checks: z.array(monitorCheckSchema)
});
export type MonitorChecksResponse = z.infer<typeof monitorChecksResponseSchema>;

export const incidentStatusSchema = z.enum(["open", "resolved"]);
export type IncidentStatus = z.infer<typeof incidentStatusSchema>;

export const incidentSchema = z.object({
  id: z.string().uuid(),
  monitorId: z.string().uuid(),
  ownerUserId: z.string().uuid(),
  status: incidentStatusSchema,
  startedAt: z.string().datetime(),
  resolvedAt: z.string().datetime().nullable(),
  durationSeconds: z.number().int().nullable(),
  failureReason: z.string().nullable(),
  resolutionReason: z.string().nullable(),
  privateNote: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});
export type Incident = z.infer<typeof incidentSchema>;

export const updateIncidentRequestSchema = z
  .object({
    privateNote: z.string().max(2000).nullable()
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one incident field must be provided"
  });
export type UpdateIncidentRequest = z.infer<
  typeof updateIncidentRequestSchema
>;

export const uptimeWindowSchema = z.enum(["24h", "7d", "30d", "all"]);
export type UptimeWindow = z.infer<typeof uptimeWindowSchema>;

export const uptimeMetricSchema = z.object({
  window: uptimeWindowSchema,
  totalChecks: z.number().int(),
  successfulChecks: z.number().int(),
  uptimePercentage: z.number(),
  averageResponseTimeMs: z.number().int().nullable()
});
export type UptimeMetric = z.infer<typeof uptimeMetricSchema>;

export const monitorDetailResponseSchema = z.object({
  monitor: monitorSchema,
  checks: z.array(monitorCheckSchema),
  incidents: z.array(incidentSchema),
  openIncident: incidentSchema.nullable(),
  metrics: z.array(uptimeMetricSchema)
});
export type MonitorDetailResponse = z.infer<
  typeof monitorDetailResponseSchema
>;

export const notificationChannelSchema = z.enum(["email", "slack", "signal"]);
export type NotificationChannel = z.infer<typeof notificationChannelSchema>;

export const notificationEventTypeSchema = z.enum([
  "monitor_down",
  "monitor_recovered",
  "test"
]);
export type NotificationEventType = z.infer<
  typeof notificationEventTypeSchema
>;

export const notificationDeliveryStatusSchema = z.enum([
  "delivered",
  "failed",
  "skipped"
]);
export type NotificationDeliveryStatus = z.infer<
  typeof notificationDeliveryStatusSchema
>;

export const notificationSettingsSchema = z.object({
  userId: z.string().uuid(),
  emailEnabled: z.boolean(),
  slackEnabled: z.boolean(),
  signalEnabled: z.boolean(),
  emailAddress: z.string().email().nullable(),
  slackWebhookUrl: z.string().url().nullable(),
  signalRecipient: z.string().min(1).nullable(),
  updatedAt: z.string().datetime()
});
export type NotificationSettings = z.infer<
  typeof notificationSettingsSchema
>;

export const updateNotificationSettingsRequestSchema = z.object({
  emailEnabled: z.boolean(),
  slackEnabled: z.boolean(),
  signalEnabled: z.boolean(),
  emailAddress: z.string().email().nullable(),
  slackWebhookUrl: z.string().url().nullable(),
  signalRecipient: z.string().min(1).nullable()
});
export type UpdateNotificationSettingsRequest = z.infer<
  typeof updateNotificationSettingsRequestSchema
>;

export const notificationDeliverySchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  monitorId: z.string().uuid().nullable(),
  incidentId: z.string().uuid().nullable(),
  channel: notificationChannelSchema,
  eventType: notificationEventTypeSchema,
  status: notificationDeliveryStatusSchema,
  attemptedAt: z.string().datetime(),
  deliveredAt: z.string().datetime().nullable(),
  errorMessage: z.string().nullable()
});
export type NotificationDelivery = z.infer<typeof notificationDeliverySchema>;

export const notificationSettingsResponseSchema = z.object({
  settings: notificationSettingsSchema
});
export type NotificationSettingsResponse = z.infer<
  typeof notificationSettingsResponseSchema
>;

export const notificationDeliveriesResponseSchema = z.object({
  deliveries: z.array(notificationDeliverySchema)
});
export type NotificationDeliveriesResponse = z.infer<
  typeof notificationDeliveriesResponseSchema
>;

export const testNotificationRequestSchema = z.object({
  channel: notificationChannelSchema
});
export type TestNotificationRequest = z.infer<
  typeof testNotificationRequestSchema
>;

export const adminDiagnosticsSchema = z.object({
  appVersion: z.string(),
  databaseReachable: z.boolean(),
  schedulerStatus: z.enum(["ok", "stale", "unknown"]),
  workerStatus: z.enum(["ok", "stale", "unknown"]),
  lastSchedulerTickAt: z.string().datetime().nullable(),
  lastWorkerTickAt: z.string().datetime().nullable(),
  lastCompletedCheckAt: z.string().datetime().nullable(),
  failedNotificationsLast24h: z.number().int()
});
export type AdminDiagnostics = z.infer<typeof adminDiagnosticsSchema>;

export const healthResponseSchema = z.object({
  ok: z.boolean(),
  service: z.literal("uptime-clanker-api"),
  timestamp: z.string().datetime()
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string()
  })
});
export type ApiError = z.infer<typeof apiErrorSchema>;
