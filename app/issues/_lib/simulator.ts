import type { GorgiasWebhook, ParsedEmail, TrustpilotWebhook } from "./adapters";
import { simulatedEmails, simulatedReviews, simulatedTickets } from "./simulated-data";

/** 24 hex characters, like a Trustpilot review id. */
function trustpilotId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Builds a webhook payload in Trustpilot's format for the n-th fake review. */
export function buildTrustpilotPayload(index: number, now = new Date(), options: { id?: string } = {}): TrustpilotWebhook {
  const review = simulatedReviews[index % simulatedReviews.length];
  const id = options.id ?? trustpilotId();
  return {
    events: [
      {
        eventName: "service-review-created",
        version: "1",
        eventData: {
          id,
          language: "fr",
          title: review.title,
          text: review.text,
          referenceId: null,
          stars: review.stars,
          createdAt: now.toISOString(),
          isVerified: true,
          link: `https://api.trustpilot.com/v1/reviews/${id}`,
          consumer: { id: trustpilotId(), name: review.name },
        },
      },
    ],
  };
}

/** Builds a webhook payload in our Gorgias HTTP integration template for the n-th fake ticket. */
export function buildGorgiasPayload(index: number, now = new Date(), options: { id?: string } = {}): GorgiasWebhook {
  const ticket = simulatedTickets[index % simulatedTickets.length];
  return {
    event: "ticket-created",
    ticket: {
      id: options.id ?? String(Math.floor(10_000_000 + Math.random() * 89_999_999)),
      subject: ticket.subject,
      channel: ticket.channel,
      created_datetime: now.toISOString(),
      customer: { name: ticket.name, email: ticket.email },
      message: ticket.message,
    },
  };
}

/** The n-th fake email, as if read from Gmail (for a demo without Gmail access). */
export function buildSimulatedEmail(index: number, now = new Date(), options: { messageId?: string } = {}): ParsedEmail {
  const email = simulatedEmails[index % simulatedEmails.length];
  return {
    messageId: options.messageId ?? `<demo-${email.id}-${now.getTime()}@demo.local>`,
    uid: 0,
    uidValidity: 0,
    fromName: email.name,
    fromAddress: email.email,
    subject: email.subject,
    text: email.text,
    date: now,
  };
}
