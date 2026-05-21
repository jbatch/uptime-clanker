import cors from "@fastify/cors";
import {
  createMonitorRequestSchema,
  createUserRequestSchema,
  healthResponseSchema,
  loginRequestSchema,
  testNotificationRequestSchema,
  updateIncidentRequestSchema,
  updateMonitorRequestSchema,
  updateNotificationSettingsRequestSchema,
  updateUserDisabledRequestSchema,
  type PublicUser
} from "@uptime-clanker/shared";
import type {
  DiagnosticsRepository,
  MonitorRepository,
  NotificationRepository,
  UserRepository
} from "@uptime-clanker/storage";
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest
} from "fastify";
import { randomUUID } from "node:crypto";
import { z, ZodError } from "zod";
import {
  signAuthToken,
  verifyAuthToken,
  type AuthClaims
} from "../auth/jwt.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import type { ApiConfig } from "../config.js";
import { sendTestNotification } from "../services/testNotifications.js";

type Dependencies = {
  config: ApiConfig;
  users: UserRepository;
  monitors: MonitorRepository;
  notifications: NotificationRepository;
  diagnostics: DiagnosticsRepository;
};

declare module "fastify" {
  interface FastifyRequest {
    auth: AuthClaims;
  }
}

function publicUser(user: PublicUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    disabled: user.disabled,
    createdAt: user.createdAt
  };
}

function error(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string
) {
  return reply.status(statusCode).send({ error: { code, message } });
}

async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  config: ApiConfig
): Promise<void> {
  const header = request.headers.authorization;
  const token = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : null;

  if (!token) {
    error(reply, 401, "unauthorized", "Missing bearer token");
    return;
  }

  try {
    request.auth = await verifyAuthToken(token, config.jwtSecret);
  } catch (_err) {
    error(reply, 401, "unauthorized", "Invalid bearer token");
  }
}

async function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
  if (request.auth.role !== "admin") {
    error(reply, 403, "forbidden", "Admin access required");
  }
}

export async function createApp(deps: Dependencies): Promise<FastifyInstance> {
  const app = Fastify({ logger: true });

  await app.register(cors, {
    origin: deps.config.webOrigins,
    credentials: false
  });

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof ZodError) {
      return error(
        reply,
        400,
        "validation_error",
        err.issues[0]?.message ?? "Invalid input"
      );
    }

    app.log.error(err);
    return error(reply, 500, "internal_error", "Something went wrong");
  });

  app.get("/health", async () =>
    healthResponseSchema.parse({
      ok: true,
      service: "uptime-clanker-api",
      timestamp: new Date().toISOString()
    })
  );

  app.post("/auth/login", async (request, reply) => {
    const body = loginRequestSchema.parse(request.body);
    const user = deps.users.findByEmail(body.email);

    if (!user || user.disabled) {
      return error(
        reply,
        401,
        "invalid_credentials",
        "Invalid email or password"
      );
    }

    const passwordMatches = await verifyPassword(
      body.password,
      user.passwordHash
    );

    if (!passwordMatches) {
      return error(
        reply,
        401,
        "invalid_credentials",
        "Invalid email or password"
      );
    }

    const safeUser = publicUser(user);
    return {
      token: await signAuthToken(
        { userId: user.id, email: user.email, role: user.role },
        deps.config.jwtSecret
      ),
      user: safeUser
    };
  });

  async function requireActiveUser(
    request: FastifyRequest,
    reply: FastifyReply
  ) {
    await requireAuth(request, reply, deps.config);

    if (reply.sent) {
      return;
    }

    const user = deps.users.findById(request.auth.userId);

    if (!user || user.disabled) {
      error(reply, 401, "unauthorized", "User is not available");
    }
  }

  app.get(
    "/auth/me",
    {
      preHandler: requireActiveUser
    },
    async (request, reply) => {
      const user = deps.users.findById(request.auth.userId);

      if (!user || user.disabled) {
        return error(reply, 401, "unauthorized", "User is not available");
      }

      return { user: publicUser(user) };
    }
  );

  app.get(
    "/monitors",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request) => {
      if (request.auth.role === "admin") {
        return { monitors: deps.monitors.listAll() };
      }

      return { monitors: deps.monitors.listForUser(request.auth.userId) };
    }
  );

  app.get(
    "/monitors/:monitorId",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request, reply) => {
      const params = z
        .object({ monitorId: z.string().uuid() })
        .parse(request.params);
      const monitor = deps.monitors.findForUser({
        monitorId: params.monitorId,
        userId: request.auth.userId,
        isAdmin: request.auth.role === "admin"
      });

      if (!monitor) {
        return error(reply, 404, "not_found", "Monitor not found");
      }

      return {
        monitor,
        checks: deps.monitors.listRecentChecks(monitor.id),
        incidents: deps.monitors.listRecentIncidents(monitor.id),
        openIncident: deps.monitors.findOpenIncident(monitor.id),
        metrics: deps.monitors.getMonitorMetrics({ monitorId: monitor.id })
      };
    }
  );

  app.get(
    "/monitors/:monitorId/checks",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request, reply) => {
      const params = z
        .object({ monitorId: z.string().uuid() })
        .parse(request.params);
      const monitor = deps.monitors.findForUser({
        monitorId: params.monitorId,
        userId: request.auth.userId,
        isAdmin: request.auth.role === "admin"
      });

      if (!monitor) {
        return error(reply, 404, "not_found", "Monitor not found");
      }

      return { checks: deps.monitors.listRecentChecks(monitor.id) };
    }
  );

  app.post(
    "/monitors",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request) => {
      const body = createMonitorRequestSchema.parse(request.body);
      return {
        monitor: deps.monitors.create({
          ...body,
          id: randomUUID(),
          ownerUserId: request.auth.userId
        })
      };
    }
  );

  app.patch(
    "/monitors/:monitorId",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request, reply) => {
      const params = z
        .object({ monitorId: z.string().uuid() })
        .parse(request.params);
      const monitor = deps.monitors.findForUser({
        monitorId: params.monitorId,
        userId: request.auth.userId,
        isAdmin: request.auth.role === "admin"
      });

      if (!monitor) {
        return error(reply, 404, "not_found", "Monitor not found");
      }

      const body = updateMonitorRequestSchema.parse(request.body);
      const updatedMonitor = deps.monitors.update(monitor.id, body);

      return { monitor: updatedMonitor };
    }
  );

  app.delete(
    "/monitors/:monitorId",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request, reply) => {
      const params = z
        .object({ monitorId: z.string().uuid() })
        .parse(request.params);
      const monitor = deps.monitors.findForUser({
        monitorId: params.monitorId,
        userId: request.auth.userId,
        isAdmin: request.auth.role === "admin"
      });

      if (!monitor) {
        return error(reply, 404, "not_found", "Monitor not found");
      }

      deps.monitors.softDelete(monitor.id);
      return reply.status(204).send();
    }
  );

  app.get(
    "/incidents",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request) => ({
      incidents: deps.monitors.listIncidentsForUser({
        userId: request.auth.userId,
        isAdmin: request.auth.role === "admin"
      })
    })
  );

  app.patch(
    "/incidents/:incidentId",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request, reply) => {
      const params = z
        .object({ incidentId: z.string().uuid() })
        .parse(request.params);
      const incident = deps.monitors.findIncidentForUser({
        incidentId: params.incidentId,
        userId: request.auth.userId,
        isAdmin: request.auth.role === "admin"
      });

      if (!incident) {
        return error(reply, 404, "not_found", "Incident not found");
      }

      const body = updateIncidentRequestSchema.parse(request.body);
      const updatedIncident = deps.monitors.updateIncidentPrivateNote({
        incidentId: incident.id,
        privateNote: body.privateNote ?? incident.privateNote
      });

      return { incident: updatedIncident };
    }
  );

  app.get(
    "/notification-settings",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request) => ({
      settings: deps.notifications.getSettings(request.auth.userId)
    })
  );

  app.put(
    "/notification-settings",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request) => {
      const body = updateNotificationSettingsRequestSchema.parse(request.body);

      return {
        settings: deps.notifications.updateSettings(request.auth.userId, body)
      };
    }
  );

  app.get(
    "/notification-deliveries",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request) => ({
      deliveries: deps.notifications.listDeliveriesForUser({
        userId: request.auth.userId,
        isAdmin: request.auth.role === "admin"
      })
    })
  );

  app.post(
    "/notification-settings/test",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
      }
    },
    async (request, reply) => {
      const user = deps.users.findById(request.auth.userId);

      if (!user || user.disabled) {
        return error(reply, 401, "unauthorized", "User is not available");
      }

      const body = testNotificationRequestSchema.parse(request.body);
      const settings = deps.notifications.getSettings(request.auth.userId);
      const delivery = await sendTestNotification({
        channel: body.channel,
        config: deps.config,
        notifications: deps.notifications,
        settings,
        user
      });

      return { delivery };
    }
  );

  app.post(
    "/admin/users",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
        if (reply.sent) {
          return;
        }
        await requireAdmin(request, reply);
      }
    },
    async (request) => {
      const body = createUserRequestSchema.parse(request.body);
      const user = await deps.users.create({
        id: randomUUID(),
        email: body.email,
        name: body.name,
        passwordHash: await hashPassword(body.password),
        role: body.role,
        createdAt: new Date().toISOString()
      });

      return { user };
    }
  );

  app.get(
    "/admin/users",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
        if (reply.sent) {
          return;
        }
        await requireAdmin(request, reply);
      }
    },
    async () => ({ users: deps.users.list() })
  );

  app.patch(
    "/admin/users/:userId/disabled",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
        if (reply.sent) {
          return;
        }
        await requireAdmin(request, reply);
      }
    },
    async (request, reply) => {
      const params = z
        .object({ userId: z.string().uuid() })
        .parse(request.params);
      const body = updateUserDisabledRequestSchema.parse(request.body);

      if (params.userId === request.auth.userId && body.disabled) {
        return error(
          reply,
          400,
          "cannot_disable_self",
          "Admins cannot disable their own account"
        );
      }

      const user = deps.users.setDisabled(params.userId, body.disabled);

      if (!user) {
        return error(reply, 404, "not_found", "User not found");
      }

      return { user };
    }
  );

  app.get(
    "/admin/diagnostics",
    {
      preHandler: async (request, reply) => {
        await requireActiveUser(request, reply);
        if (reply.sent) {
          return;
        }
        await requireAdmin(request, reply);
      }
    },
    async () => ({
      diagnostics: deps.diagnostics.getAdminDiagnostics({
        appVersion: deps.config.appVersion
      })
    })
  );

  return app;
}
