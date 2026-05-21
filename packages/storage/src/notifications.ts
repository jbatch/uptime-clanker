import {
  type NotificationChannel,
  type NotificationDelivery,
  type NotificationDeliveryStatus,
  type NotificationEventType,
  type NotificationSettings,
  type UpdateNotificationSettingsRequest
} from "@uptime-clanker/shared";
import { randomUUID } from "node:crypto";
import type { DatabaseConnection } from "./connection.js";

type NotificationSettingsRow = {
  user_id: string;
  email_enabled: 0 | 1;
  slack_enabled: 0 | 1;
  signal_enabled: 0 | 1;
  email_address: string | null;
  slack_webhook_url: string | null;
  signal_recipient: string | null;
  updated_at: string;
};

type NotificationDeliveryRow = {
  id: string;
  user_id: string;
  monitor_id: string | null;
  incident_id: string | null;
  channel: NotificationChannel;
  event_type: NotificationEventType;
  status: NotificationDeliveryStatus;
  attempted_at: string;
  delivered_at: string | null;
  error_message: string | null;
};

function mapSettings(row: NotificationSettingsRow): NotificationSettings {
  return {
    userId: row.user_id,
    emailEnabled: row.email_enabled === 1,
    slackEnabled: row.slack_enabled === 1,
    signalEnabled: row.signal_enabled === 1,
    emailAddress: row.email_address,
    slackWebhookUrl: row.slack_webhook_url,
    signalRecipient: row.signal_recipient,
    updatedAt: row.updated_at
  };
}

function mapDelivery(row: NotificationDeliveryRow): NotificationDelivery {
  return {
    id: row.id,
    userId: row.user_id,
    monitorId: row.monitor_id,
    incidentId: row.incident_id,
    channel: row.channel,
    eventType: row.event_type,
    status: row.status,
    attemptedAt: row.attempted_at,
    deliveredAt: row.delivered_at,
    errorMessage: row.error_message
  };
}

export class NotificationRepository {
  constructor(private readonly db: DatabaseConnection) {}

  getSettings(userId: string): NotificationSettings {
    const row = this.db
      .prepare("SELECT * FROM notification_settings WHERE user_id = ?")
      .get(userId) as NotificationSettingsRow | undefined;

    if (row) {
      return mapSettings(row);
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        `
          INSERT INTO notification_settings (
            user_id,
            email_enabled,
            slack_enabled,
            signal_enabled,
            updated_at
          )
          VALUES (?, 0, 0, 0, ?)
        `
      )
      .run(userId, now);

    return {
      userId,
      emailEnabled: false,
      slackEnabled: false,
      signalEnabled: false,
      emailAddress: null,
      slackWebhookUrl: null,
      signalRecipient: null,
      updatedAt: now
    };
  }

  updateSettings(
    userId: string,
    input: UpdateNotificationSettingsRequest
  ): NotificationSettings {
    const now = new Date().toISOString();

    this.db
      .prepare(
        `
          INSERT INTO notification_settings (
            user_id,
            email_enabled,
            slack_enabled,
            signal_enabled,
            email_address,
            slack_webhook_url,
            signal_recipient,
            updated_at
          )
          VALUES (
            @userId,
            @emailEnabled,
            @slackEnabled,
            @signalEnabled,
            @emailAddress,
            @slackWebhookUrl,
            @signalRecipient,
            @updatedAt
          )
          ON CONFLICT(user_id) DO UPDATE SET
            email_enabled = excluded.email_enabled,
            slack_enabled = excluded.slack_enabled,
            signal_enabled = excluded.signal_enabled,
            email_address = excluded.email_address,
            slack_webhook_url = excluded.slack_webhook_url,
            signal_recipient = excluded.signal_recipient,
            updated_at = excluded.updated_at
        `
      )
      .run({
        userId,
        emailEnabled: input.emailEnabled ? 1 : 0,
        slackEnabled: input.slackEnabled ? 1 : 0,
        signalEnabled: input.signalEnabled ? 1 : 0,
        emailAddress: input.emailAddress,
        slackWebhookUrl: input.slackWebhookUrl,
        signalRecipient: input.signalRecipient,
        updatedAt: now
      });

    return this.getSettings(userId);
  }

  recordDelivery(input: {
    userId: string;
    monitorId?: string | null;
    incidentId?: string | null;
    channel: NotificationChannel;
    eventType: NotificationEventType;
    status: NotificationDeliveryStatus;
    attemptedAt?: string;
    deliveredAt?: string | null;
    errorMessage?: string | null;
  }): NotificationDelivery {
    const delivery: NotificationDelivery = {
      id: randomUUID(),
      userId: input.userId,
      monitorId: input.monitorId ?? null,
      incidentId: input.incidentId ?? null,
      channel: input.channel,
      eventType: input.eventType,
      status: input.status,
      attemptedAt: input.attemptedAt ?? new Date().toISOString(),
      deliveredAt: input.deliveredAt ?? null,
      errorMessage: input.errorMessage ?? null
    };

    this.db
      .prepare(
        `
          INSERT INTO notification_deliveries (
            id,
            user_id,
            monitor_id,
            incident_id,
            channel,
            event_type,
            status,
            attempted_at,
            delivered_at,
            error_message
          )
          VALUES (
            @id,
            @userId,
            @monitorId,
            @incidentId,
            @channel,
            @eventType,
            @status,
            @attemptedAt,
            @deliveredAt,
            @errorMessage
          )
        `
      )
      .run(delivery);

    return delivery;
  }

  listDeliveriesForUser(input: {
    userId: string;
    isAdmin: boolean;
    limit?: number;
  }): NotificationDelivery[] {
    const rows = this.db
      .prepare(
        `
          SELECT notification_deliveries.*
          FROM notification_deliveries
          WHERE @isAdmin = 1 OR user_id = @userId
          ORDER BY attempted_at DESC
          LIMIT @limit
        `
      )
      .all({
        userId: input.userId,
        isAdmin: input.isAdmin ? 1 : 0,
        limit: input.limit ?? 100
      }) as NotificationDeliveryRow[];

    return rows.map(mapDelivery);
  }

  countFailedSince(since: string): number {
    const row = this.db
      .prepare(
        `
          SELECT COUNT(*) AS count
          FROM notification_deliveries
          WHERE status = 'failed' AND attempted_at >= ?
        `
      )
      .get(since) as { count: number };

    return row.count;
  }
}
