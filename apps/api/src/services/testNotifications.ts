import type {
  NotificationChannel,
  NotificationDelivery,
  NotificationSettings,
  PublicUser
} from "@uptime-clanker/shared";
import type { NotificationRepository } from "@uptime-clanker/storage";
import net from "node:net";
import tls from "node:tls";
import type { ApiConfig } from "../config.js";

export async function sendTestNotification(input: {
  channel: NotificationChannel;
  config: ApiConfig;
  notifications: NotificationRepository;
  settings: NotificationSettings;
  user: PublicUser;
}): Promise<NotificationDelivery> {
  const attemptedAt = new Date().toISOString();

  try {
    await sendForChannel(input);
    return input.notifications.recordDelivery({
      userId: input.user.id,
      channel: input.channel,
      eventType: "test",
      status: "delivered",
      attemptedAt,
      deliveredAt: new Date().toISOString()
    });
  } catch (err) {
    return input.notifications.recordDelivery({
      userId: input.user.id,
      channel: input.channel,
      eventType: "test",
      status: "failed",
      attemptedAt,
      errorMessage: describeDeliveryError(err)
    });
  }
}

function describeDeliveryError(err: unknown): string {
  if (!(err instanceof Error)) {
    return "Test notification failed";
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

async function sendForChannel(input: {
  channel: NotificationChannel;
  config: ApiConfig;
  settings: NotificationSettings;
  user: PublicUser;
}): Promise<void> {
  const subject = "[Uptime Clanker] Test notification";
  const text = [
    `Test notification for ${input.user.name}`,
    "Your notification channel is able to receive messages from this Uptime Clanker instance."
  ].join("\n");

  if (input.channel === "email") {
    if (!input.settings.emailAddress) {
      throw new Error("Email address is not configured");
    }

    await sendSmtpEmail({
      host: input.config.smtpHost,
      port: input.config.smtpPort,
      secure: input.config.smtpSecure,
      username: input.config.smtpUsername,
      password: input.config.smtpPassword,
      from: input.config.smtpFrom,
      to: input.settings.emailAddress,
      subject,
      text
    });
    return;
  }

  if (input.channel === "slack") {
    if (!input.settings.slackWebhookUrl) {
      throw new Error("Slack webhook URL is not configured");
    }

    await sendSlackWebhook({
      webhookUrl: input.settings.slackWebhookUrl,
      text
    });
    return;
  }

  if (!input.settings.signalRecipient) {
    throw new Error("Signal recipient is not configured");
  }

  await sendSignalWebhook({
    endpoint: input.config.signalEndpoint,
    token: input.config.signalToken,
    fromNumber: input.config.signalFromNumber,
    recipient: input.settings.signalRecipient,
    text
  });
}

async function sendSlackWebhook(input: {
  webhookUrl: string;
  text: string;
}): Promise<void> {
  const response = await fetch(input.webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: input.text })
  });

  if (!response.ok) {
    throw new Error(`Slack webhook returned HTTP ${response.status}`);
  }
}

async function sendSignalWebhook(input: {
  endpoint: string | null;
  token: string | null;
  fromNumber: string | null;
  recipient: string;
  text: string;
}): Promise<void> {
  if (!input.endpoint) {
    throw new Error("Signal endpoint is not configured");
  }

  const headers = new Headers({ "content-type": "application/json" });
  if (input.token) {
    headers.set("authorization", `Bearer ${input.token}`);
  }

  const response = await fetch(input.endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      message: input.text,
      number: input.fromNumber,
      recipients: [input.recipient]
    })
  });

  if (!response.ok) {
    throw new Error(`Signal endpoint returned HTTP ${response.status}`);
  }
}

async function sendSmtpEmail(input: {
  host: string | null;
  port: number;
  secure: boolean;
  username: string | null;
  password: string | null;
  from: string | null;
  to: string;
  subject: string;
  text: string;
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
