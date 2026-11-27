import { describe, expect, it } from "vitest";
import { fromEmail, fromGorgiasWebhook, fromTrustpilotWebhook, stripQuotedReply } from "@/app/issues/_lib/adapters";
import { buildGorgiasPayload, buildTrustpilotPayload } from "@/app/issues/_lib/simulator";

describe("Trustpilot adapter", () => {
  it("reads Trustpilot's documented webhook format", () => {
    const [feedback] = fromTrustpilotWebhook({
      events: [
        {
          eventName: "service-review-created",
          version: "1",
          eventData: {
            id: "53bffd360000640002975387",
            language: "fr",
            title: "Super service",
            text: "Rien à signaler sauf l'excellence du service client.",
            referenceId: "ABC-123-xyz",
            stars: 5,
            createdAt: "2017-05-20T09:34:44.000Z",
            isVerified: true,
            consumer: { id: "c1", name: "Marie" },
          },
        },
      ],
    });
    expect(feedback).toMatchObject({
      source: "trustpilot",
      externalId: "53bffd360000640002975387",
      authorName: "Marie",
      subject: "Super service",
      rating: 5,
      receivedAt: "2017-05-20T09:34:44.000Z",
    });
  });

  it("ignores deletions and keeps creations", () => {
    const payload = buildTrustpilotPayload(0);
    payload.events.push({ ...payload.events[0], eventName: "service-review-deleted" });
    expect(fromTrustpilotWebhook(payload)).toHaveLength(1);
  });

  it("rejects a payload without events or with invalid stars", () => {
    expect(() => fromTrustpilotWebhook({})).toThrow();
    const payload = buildTrustpilotPayload(0);
    payload.events[0].eventData.stars = 9;
    expect(() => fromTrustpilotWebhook(payload)).toThrow();
  });
});

describe("Gorgias adapter", () => {
  it("reads our HTTP integration template, with ids sent as strings", () => {
    const [feedback] = fromGorgiasWebhook({
      event: "ticket-created",
      ticket: {
        id: 12345678,
        subject: "Lien de paiement en erreur",
        channel: "email",
        created_datetime: "2026-11-26T10:00:00Z",
        customer: { name: "Claire", email: "claire@exemple.fr" },
        message: "Nos liens de paiement sont refusés.",
      },
    });
    expect(feedback).toMatchObject({
      source: "gorgias",
      externalId: "12345678",
      authorEmail: "claire@exemple.fr",
      body: "Nos liens de paiement sont refusés.",
      rating: null,
    });
  });

  it("skips other events and empty tickets", () => {
    expect(fromGorgiasWebhook({ event: "ticket-updated", ticket: { id: "1", message: "x" } })).toEqual([]);
    expect(fromGorgiasWebhook({ event: "ticket-created", ticket: { id: "1", message: "  " } })).toEqual([]);
  });

  it("accepts every simulated ticket", () => {
    for (let i = 0; i < 12; i++) expect(fromGorgiasWebhook(buildGorgiasPayload(i))).toHaveLength(1);
  });
});

describe("Email adapter", () => {
  it("removes the quoted thread of a reply", () => {
    const text = "Merci, l'export Excel serait top.\n\nLe mer. 25 nov. 2026 à 10:00, Support <s@x.fr> a écrit :\n> Bonjour,\n> ...";
    expect(stripQuotedReply(text)).toBe("Merci, l'export Excel serait top.");
  });

  it("uses the Message-ID as external id, or the IMAP uid without one", () => {
    const base = { uid: 42, uidValidity: 7, fromName: "Léa", fromAddress: "Lea@Exemple.fr", subject: "Bug", text: "Ça plante", date: new Date("2026-11-26T09:00:00Z") };
    expect(fromEmail({ ...base, messageId: "<abc@mail>" })).toMatchObject({ externalId: "<abc@mail>", authorEmail: "lea@exemple.fr" });
    expect(fromEmail({ ...base, messageId: null })?.externalId).toBe("imap:7:42");
  });

  it("falls back to the subject when the body is empty, and skips empty emails", () => {
    const base = { messageId: "<x>", uid: 1, uidValidity: 1, fromName: null, fromAddress: null, date: null };
    expect(fromEmail({ ...base, subject: "Export PDF ?", text: "" })?.body).toBe("Export PDF ?");
    expect(fromEmail({ ...base, subject: null, text: null })).toBeNull();
  });
});

describe("Links to the original", () => {
  it("links Trustpilot reviews, Gorgias tickets and Gmail messages", async () => {
    const { gmailMessageUrl, gorgiasTicketUrl } = await import("@/app/issues/_lib/adapters");
    const [review] = fromTrustpilotWebhook(buildTrustpilotPayload(0));
    expect(review.sourceUrl).toBe(`https://www.trustpilot.com/reviews/${review.externalId}`);
    expect(gorgiasTicketUrl("123", "acme")).toBe("https://acme.gorgias.com/app/ticket/123");
    expect(gorgiasTicketUrl("123", "")).toBeNull();
    expect(gmailMessageUrl("<abc@mail.gmail.com>")).toBe("https://mail.google.com/mail/u/0/#search/rfc822msgid%3Aabc%40mail.gmail.com");
    expect(gmailMessageUrl(null)).toBeNull();
  });
});
