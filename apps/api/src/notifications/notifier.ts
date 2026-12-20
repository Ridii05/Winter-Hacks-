import type { NotificationRecord, Room } from "@secret-santa/core";
import { makeId, nowIso } from "@secret-santa/core";
import { signedAwsFetch, type AwsCredentials } from "../lib/sigv4";

export interface NotifierConfig {
  sesEnabled: boolean;
  sesFromEmail: string;
  region: string;
  awsCredentials?: AwsCredentials;
}

export interface QueueNotificationInput {
  participantId: string;
  to: string;
  subject: string;
  body: string;
  template: string;
  dedupeKey?: string;
  channel?: "email" | "in-app";
  meta?: Record<string, string>;
}

export interface QueueNotificationResult {
  record: NotificationRecord;
  skipped: boolean;
}

/**
 * Every notification is written to the room's Notification Outbox with the
 * exact subject/body that would be emailed. When SES is enabled (and AWS
 * credentials exist) it also delivers via Amazon SES v2. Locally it simply
 * stays `captured` in the outbox — zero credentials needed.
 */
export class Notifier {
  constructor(private readonly config: NotifierConfig) {}

  async queue(room: Room, input: QueueNotificationInput): Promise<QueueNotificationResult> {
    if (input.dedupeKey) {
      const existing = room.notifications.find(
        (notification) =>
          notification.participantId === input.participantId &&
          notification.dedupeKey === input.dedupeKey,
      );
      if (existing) return { record: existing, skipped: true };
    }

    const channel = input.channel ?? "email";
    const record: NotificationRecord = {
      id: makeId("ntf"),
      participantId: input.participantId,
      channel,
      to: input.to,
      subject: input.subject,
      body: input.body,
      template: input.template,
      status: "captured",
      provider: "outbox",
      createdAt: nowIso(),
      ...(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}),
      ...(input.meta ? { meta: input.meta } : {}),
    };

    const canSendViaSes =
      channel === "email" &&
      this.config.sesEnabled &&
      Boolean(this.config.awsCredentials) &&
      !input.to.endsWith(".local");

    if (canSendViaSes) {
      record.provider = "ses";
      try {
        const messageId = await this.sendViaSes(record.to, record.subject, record.body);
        record.status = "sent";
        record.meta = { ...(record.meta ?? {}), ...(messageId ? { sesMessageId: messageId } : {}) };
      } catch (error) {
        record.status = "failed";
        record.meta = {
          ...(record.meta ?? {}),
          error: (error as Error).message.slice(0, 200),
        };
        console.warn("[notifier] SES send failed; kept in outbox:", (error as Error).message);
      }
    }

    room.notifications.push(record);
    return { record, skipped: false };
  }

  private async sendViaSes(to: string, subject: string, body: string): Promise<string | undefined> {
    const credentials = this.config.awsCredentials!;
    const response = await signedAwsFetch({
      url: `https://email.${this.config.region}.amazonaws.com/v2/email/outbound-emails`,
      service: "ses",
      region: this.config.region,
      method: "POST",
      body: JSON.stringify({
        FromEmailAddress: this.config.sesFromEmail,
        Destination: { ToAddresses: [to] },
        Content: {
          Simple: {
            Subject: { Data: subject, Charset: "UTF-8" },
            Body: { Text: { Data: body, Charset: "UTF-8" } },
          },
        },
      }),
      credentials,
      timeoutMs: 8_000,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`SES HTTP ${response.status}: ${text.slice(0, 200)}`);
    try {
      return (JSON.parse(text) as { MessageId?: string }).MessageId;
    } catch {
      return undefined;
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Copy deck — deliberately spoiler-free so emails never leak a match         */
/* -------------------------------------------------------------------------- */

export function drawReadyEmail(roomName: string, participantName: string): { subject: string; body: string } {
  return {
    subject: `🎁 ${roomName}: your Secret Santa match is ready`,
    body: [
      `Hi ${participantName},`,
      "",
      "The draw is complete and your match is waiting inside the app. We never put names in email, so your surprise stays a surprise.",
      "",
      "Open Secret Santa, Sorted → My Match to tap and reveal who you are gifting.",
    ].join("\n"),
  };
}

export function reassignmentEmail(roomName: string, participantName: string): { subject: string; body: string } {
  return {
    subject: `🔁 ${roomName}: your Secret Santa match was updated`,
    body: [
      `Hi ${participantName},`,
      "",
      "Someone had to step out of the exchange. Instead of reshuffling the whole room, the circle was quietly re-spliced and only your assignment changed.",
      "",
      "Open Secret Santa, Sorted → My Match to see your updated giftee. Everyone else's plans are untouched, and no one else can see your match.",
    ].join("\n"),
  };
}

export function replacementWelcomeEmail(roomName: string, participantName: string): { subject: string; body: string } {
  return {
    subject: `🎁 Welcome to ${roomName} — your replacement match is ready`,
    body: [
      `Hi ${participantName},`,
      "",
      "You have joined the exchange as a late replacement. The circle was spliced just for you, so everyone else's gifts stay on track.",
      "",
      "Open Secret Santa, Sorted → My Match to tap and reveal who you are gifting.",
    ].join("\n"),
  };
}

export function deadlineReminderEmail(
  roomName: string,
  participantName: string,
  deadlineLabel: string,
): { subject: string; body: string } {
  return {
    subject: `⏳ ${roomName}: shipping deadline is ${deadlineLabel}`,
    body: [
      `Hi ${participantName},`,
      "",
      `A gentle elf reminder: gifts for ${roomName} should be on their way by ${deadlineLabel}.`,
      "",
      "Open Secret Santa, Sorted → My Match to update your parcel status or ask your giftee an anonymous question in Elf Chat.",
    ].join("\n"),
  };
}
