import { z } from "zod";
import type { NewFeedback } from "./types";

/*
 * Channel adapters: turn each source's payload into a NewFeedback. Pure
 * functions, used both by the real webhooks and by the simulator.
 */

const MAX_BODY = 10_000;

function clean(text: string | null | undefined): string | null {
  const value = text?.replace(/\r\n/g, "\n").trim();
  return value ? value.slice(0, MAX_BODY) : null;
}

function toIso(value: string | Date | null | undefined, fallback = new Date()): string {
  const date = value ? new Date(value) : fallback;
  return Number.isNaN(date.getTime()) ? fallback.toISOString() : date.toISOString();
}

/* ---------- Trustpilot ---------- */

/**
 * Trustpilot webhook format (Trustpilot Business → Integrations → Webhooks):
 * { "events": [{ "eventName": "service-review-created", "version": "1", "eventData": { ... } }] }
 */
const trustpilotEventSchema = z.object({
  eventName: z.string(),
  version: z.string().optional(),
  eventData: z.object({
    id: z.string(),
    language: z.string().optional(),
    title: z.string().nullish(),
    text: z.string().nullish(),
    referenceId: z.string().nullish(),
    stars: z.coerce.number().int().min(1).max(5),
    createdAt: z.string(),
    isVerified: z.boolean().optional(),
    link: z.string().optional(),
    consumer: z.object({ id: z.string().optional(), name: z.string().nullish() }).optional(),
  }),
});

export const trustpilotWebhookSchema = z.object({ events: z.array(trustpilotEventSchema).min(1) });
export type TrustpilotWebhook = z.infer<typeof trustpilotWebhookSchema>;

/** Only new and edited reviews become feedback (deletions are ignored). */
const TRUSTPILOT_EVENTS = new Set(["service-review-created", "service-review-updated", "product-review-created"]);

export function fromTrustpilotWebhook(payload: unknown): NewFeedback[] {
  const { events } = trustpilotWebhookSchema.parse(payload);
  return events
    .filter((event) => TRUSTPILOT_EVENTS.has(event.eventName))
    .map(({ eventData: review, ...event }) => ({
      source: "trustpilot",
      externalId: review.id,
      authorName: clean(review.consumer?.name),
      authorEmail: null,
      subject: clean(review.title),
      body: clean(review.text) ?? clean(review.title) ?? "(avis sans texte)",
      rating: review.stars,
      receivedAt: toIso(review.createdAt),
      sourceUrl: `https://www.trustpilot.com/reviews/${encodeURIComponent(review.id)}`,
      raw: { ...event, eventData: review },
    }));
}

/* ---------- Gorgias ---------- */

/**
 * Gorgias HTTP integrations send the body you template in Gorgias
 * (Settings → HTTP integration). The template we use is in the README:
 * { "event": "ticket-created", "ticket": { "id", "subject", "channel",
 *   "created_datetime", "customer": { "name", "email" }, "message" } }
 * Template variables arrive as strings, hence the coercion.
 */
export const gorgiasWebhookSchema = z.object({
  event: z.string().default("ticket-created"),
  ticket: z.object({
    id: z.coerce.string().min(1),
    subject: z.string().nullish(),
    channel: z.string().nullish(),
    created_datetime: z.string().nullish(),
    customer: z.object({ name: z.string().nullish(), email: z.string().nullish() }).nullish(),
    message: z.string().nullish(),
  }),
});
export type GorgiasWebhook = z.infer<typeof gorgiasWebhookSchema>;

/** GORGIAS_DOMAIN is the subdomain of your helpdesk (xxx in xxx.gorgias.com), to link to tickets. */
export function gorgiasTicketUrl(ticketId: string, domain = process.env.GORGIAS_DOMAIN): string | null {
  return domain ? `https://${domain}.gorgias.com/app/ticket/${encodeURIComponent(ticketId)}` : null;
}

export function fromGorgiasWebhook(payload: unknown): NewFeedback[] {
  const { event, ticket } = gorgiasWebhookSchema.parse(payload);
  if (event !== "ticket-created" && event !== "ticket-message-created") return [];
  const body = clean(ticket.message) ?? clean(ticket.subject);
  if (!body) return [];
  return [
    {
      source: "gorgias",
      externalId: ticket.id,
      authorName: clean(ticket.customer?.name),
      authorEmail: clean(ticket.customer?.email),
      subject: clean(ticket.subject),
      body,
      rating: null,
      receivedAt: toIso(ticket.created_datetime),
      sourceUrl: gorgiasTicketUrl(ticket.id),
      raw: { event, ticket },
    },
  ];
}

/* ---------- Email ---------- */

export interface ParsedEmail {
  messageId: string | null;
  uid: number;
  uidValidity: number;
  fromName: string | null;
  fromAddress: string | null;
  subject: string | null;
  text: string | null;
  date: Date | null;
}

/** Drops the quoted thread under "Le ... a écrit :" / "On ... wrote:" and "> " lines. */
export function stripQuotedReply(text: string): string {
  const lines = text.split("\n");
  const cut = lines.findIndex((line) => /^(le .+ a écrit\s*:|on .+ wrote\s*:)\s*$/i.test(line.trim()) || /^-{2,}\s*original message/i.test(line.trim()));
  const kept = (cut === -1 ? lines : lines.slice(0, cut)).filter((line) => !line.startsWith(">"));
  return kept.join("\n").trim();
}

/** Opens the message in Gmail (search by Message-ID), for the account signed in to Gmail. */
export function gmailMessageUrl(messageId: string | null): string | null {
  if (!messageId) return null;
  return `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(`rfc822msgid:${messageId.replace(/^<|>$/g, "")}`)}`;
}

export function fromEmail(email: ParsedEmail): NewFeedback | null {
  const body = clean(email.text ? stripQuotedReply(email.text) : null) ?? clean(email.subject);
  if (!body) return null;
  return {
    source: "email",
    externalId: email.messageId ?? `imap:${email.uidValidity}:${email.uid}`,
    authorName: clean(email.fromName),
    authorEmail: clean(email.fromAddress)?.toLowerCase() ?? null,
    subject: clean(email.subject),
    body,
    rating: null,
    receivedAt: toIso(email.date),
    sourceUrl: gmailMessageUrl(email.messageId),
    raw: { messageId: email.messageId, uid: email.uid, uidValidity: email.uidValidity },
  };
}
