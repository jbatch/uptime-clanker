import type {
  Incident,
  Monitor,
  NotificationChannel,
  NotificationEventType,
  NotificationSettings
} from "@uptime-clanker/shared";
import type { NotificationRepository } from "@uptime-clanker/storage";
import net from "node:net";
import tls from "node:tls";
import type { WorkerConfig } from "./config.js";

export type NotificationAdapters = {
  email: (message: EmailMessage) => Promise<void>;
  slack: (message: WebhookMessage) => Promise<void>;
  signal: (message: SignalMessage) => Promise<void>;
};

export type NotificationDispatcher = (input: {
  monitor: Monitor;
  incident: Incident;
  eventType: NotificationEventType;
}) => Promise<void>;

type EmailMessage = {
  to: string;
  subject: string;
  text: string;
};

type WebhookMessage = {
  webhookUrl: string;
  text: string;
};

type SignalMessage = {
  endpoint: string;
  token: string | null;
  fromNumber: string | null;
  recipient: string;
  text: string;
};

type ChannelPlan = {
  channel: NotificationChannel;
  enabled: boolean;
  missingDestination: boolean;
  send: () => Promise<void>;
};

function eventTitle(eventType: NotificationEventType): string {
  return eventType === "monitor_down" ? "Monitor down" : "Monitor recovered";
}

function buildMessage(input: {
  monitor: Monitor;
  incident: Incident;
  eventType: NotificationEventType;
}): { subject: string; text: string } {
  const status =
    input.eventType === "monitor_down"
      ? `down: ${input.incident.failureReason ?? input.monitor.lastError ?? "check failed"}`
      : "recovered";
  const subject = `[Uptime Clanker] ${input.monitor.name} ${status}`;

  return {
    subject,
    text: [
      `${eventTitle(input.eventType)}: ${input.monitor.name}`,
      `URL: ${input.monitor.url}`,
      `Status: ${input.monitor.status}`,
      `Incident started: ${input.incident.startedAt}`,
      input.incident.resolvedAt
        ? `Incident resolved: ${input.incident.resolvedAt}`
        : null,
      input.incident.failureReason
        ? `Failure: ${input.incident.failureReason}`
        : null,
      input.incident.resolutionReason
        ? `Resolution: ${input.incident.resolutionReason}`
        : null
    ]
      .filter((line): line is string => line !== null)
      .join("\n")
  };
}

function plansForSettings(input: {
  settings: NotificationSettings;
  adapters: NotificationAdapters;
  config: WorkerConfig;
  subject: string;
  text: string;
}): ChannelPlan[] {
  return [
    {
      channel: "email",
      enabled: input.settings.emailEnabled,
      missingDestination: !input.settings.emailAddress,
      send: () =>
        input.adapters.email({
          to: input.settings.emailAddress ?? "",
          subject: input.subject,
          text: input.text
        })
    },
    {
      channel: "slack",
      enabled: input.settings.slackEnabled,
      missingDestination: !input.settings.slackWebhookUrl,
      send: () =>
        input.adapters.slack({
          webhookUrl: input.settings.slackWebhookUrl ?? "",
          text: input.text
        })
    },
    {
      channel: "signal",
      enabled: input.settings.signalEnabled,
      missingDestination: !input.settings.signalRecipient,
      send: () =>
        input.adapters.signal({
          endpoint: input.config.signalEndpoint ?? "",
          token: input.config.signalToken,
          fromNumber: input.config.signalFromNumber,
          recipient: input.settings.signalRecipient ?? "",
          text: input.text
        })
    }
  ];
}

export function createNotificationDispatcher(input: {
  notifications: NotificationRepository;
  config: WorkerConfig;
  adapters?: Partial<NotificationAdapters>;
}): NotificationDispatcher {
  const adapters = createNotificationAdapters(input.config, input.adapters);

  return async ({ monitor, incident, eventType }) => {
    const settings = input.notifications.getSettings(monitor.ownerUserId);
    const message = buildMessage({ monitor, incident, eventType });
    const plans = plansForSettings({
      settings,
      adapters,
      config: input.config,
      subject: message.subject,
      text: message.text
    });

    for (const plan of plans) {
      const attemptedAt = new Date().toISOString();

      if (!plan.enabled) {
        input.notifications.recordDelivery({
          userId: monitor.ownerUserId,
          monitorId: monitor.id,
          incidentId: incident.id,
          channel: plan.channel,
          eventType,
          status: "skipped",
          attemptedAt,
          errorMessage: "Channel disabled"
        });
        continue;
      }

      if (plan.missingDestination) {
        input.notifications.recordDelivery({
          userId: monitor.ownerUserId,
          monitorId: monitor.id,
          incidentId: incident.id,
          channel: plan.channel,
          eventType,
          status: "failed",
          attemptedAt,
          errorMessage: "Notification destination is not configured"
        });
        continue;
      }

      try {
        await plan.send();
        const deliveredAt = new Date().toISOString();
        input.notifications.recordDelivery({
          userId: monitor.ownerUserId,
          monitorId: monitor.id,
          incidentId: incident.id,
          channel: plan.channel,
          eventType,
          status: "delivered",
          attemptedAt,
          deliveredAt
        });
      } catch (err) {
        input.notifications.recordDelivery({
          userId: monitor.ownerUserId,
          monitorId: monitor.id,
          incidentId: incident.id,
          channel: plan.channel,
          eventType,
          status: "failed",
          attemptedAt,
          errorMessage: describeDeliveryError(err)
        });
      }
    }
  };
}

function describeDeliveryError(err: unknown): string {
  if (!(err instanceof Error)) {
    return "Delivery failed";
  }

  const cause = err.cause;
  if (cause instanceof Error && cause.message) {
    return `${err.message}: ${cause.message}`;
  }

  if (typeof cause === "object" && cause !== null) {
    const detail = cause as {
      address?: string;
      code?: string;
      hostname?: string;
      port?: number;
      syscall?: string;
    };
    const target = [detail.hostname ?? detail.address, detail.port]
      .filter((value) => value !== undefined)
      .join(":");
    const parts = [detail.code, detail.syscall, target].filter(Boolean);

    if (parts.length > 0) {
      return `${err.message}: ${parts.join(" ")}`;
    }
  }

  return err.message;
}

export function createNotificationAdapters(
  config: WorkerConfig,
  overrides: Partial<NotificationAdapters> = {}
): NotificationAdapters {
  return {
    email:
      overrides.email ??
      ((message) =>
        sendSmtpEmail({
          host: config.smtpHost,
          port: config.smtpPort,
          secure: config.smtpSecure,
          username: config.smtpUsername,
          password: config.smtpPassword,
          from: config.smtpFrom,
          ...message
        })),
    slack: overrides.slack ?? sendSlackWebhook,
    signal: overrides.signal ?? sendSignalWebhook
  };
}

async function sendSlackWebhook(message: WebhookMessage): Promise<void> {
  const response = await fetch(message.webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: message.text })
  });

  if (!response.ok) {
    throw new Error(`Slack webhook returned HTTP ${response.status}`);
  }
}

async function sendSignalWebhook(message: SignalMessage): Promise<void> {
  if (!message.endpoint) {
    throw new Error("Signal endpoint is not configured");
  }

  const headers = new Headers({ "content-type": "application/json" });
  if (message.token) {
    headers.set("authorization", `Bearer ${message.token}`);
  }

  const response = await fetch(message.endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      message: message.text,
      number: message.fromNumber,
      recipients: [message.recipient]
    })
  });

  if (!response.ok) {
    throw new Error(`Signal endpoint returned HTTP ${response.status}`);
  }
}

async function sendSmtpEmail(input: EmailMessage & {
  host: string | null;
  port: number;
  secure: boolean;
  username: string | null;
  password: string | null;
  from: string | null;
}): Promise<void> {
  if (!input.host || !input.from) {
    throw new Error("SMTP host and from address are required");
  }

  const socket = input.secure
    ? tls.connect(input.port, input.host)
    : net.connect(input.port, input.host);

  socket.setEncoding("utf8");

  let buffer = "";
  const waitFor = (expectedPrefix: string) =>
    new Promise<void>((resolve, reject) => {
      const onData = (chunk: string) => {
        buffer += chunk;
        const lines = buffer.split("\r\n");
        const lastLine = [...lines]
          .reverse()
          .find((line) => line.length > 0);
        if (!lastLine) {
          return;
        }
        if (lastLine.startsWith(expectedPrefix)) {
          socket.off("data", onData);
          resolve();
        } else if (/^[45]\d\d/.test(lastLine)) {
          socket.off("data", onData);
          reject(new Error(`SMTP error: ${lastLine}`));
        }
      };
      socket.on("data", onData);
      socket.once("error", reject);
    });

  const send = (line: string) => {
    buffer = "";
    socket.write(`${line}\r\n`);
  };

  await waitFor("220");
  send(`EHLO ${input.host}`);
  await waitFor("250");

  if (input.username && input.password) {
    const auth = Buffer.from(
      `\0${input.username}\0${input.password}`,
      "utf8"
    ).toString("base64");
    send(`AUTH PLAIN ${auth}`);
    await waitFor("235");
  }

  send(`MAIL FROM:<${input.from}>`);
  await waitFor("250");
  send(`RCPT TO:<${input.to}>`);
  await waitFor("250");
  send("DATA");
  await waitFor("354");
  send(
    [
      `From: ${input.from}`,
      `To: ${input.to}`,
      `Subject: ${input.subject}`,
      "Content-Type: text/plain; charset=utf-8",
      "",
      input.text,
      "."
    ].join("\r\n")
  );
  await waitFor("250");
  send("QUIT");
  socket.end();
}
