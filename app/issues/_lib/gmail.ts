import "server-only";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { fromEmail } from "./adapters";
import { getEmailSyncState, insertFeedbacks, saveEmailSyncState } from "./store";
import type { NewFeedback } from "./types";

/*
 * Reads the feedback emails from Gmail over IMAP (imap.gmail.com:993) with an
 * app password. Only emails sent to FEEDBACK_EMAIL_ADDRESS (the +thiga alias)
 * are kept, using Gmail's own search (X-GM-RAW "to:...").
 */

/** Don't hit Gmail more than about once a minute, even with several tabs open. */
const MIN_INTERVAL_MS = 45_000;
/** Per run; the rest is picked up by the next runs. */
const MAX_MESSAGES_PER_RUN = 50;
/** First sync only looks back this far. */
const FIRST_SYNC_WINDOW = "30d";

export type EmailSyncResult =
  | { status: "ok"; fetched: number; inserted: number; lastSyncedAt: string }
  | { status: "skipped"; lastSyncedAt: string }
  | { status: "not_configured" }
  | { status: "error"; message: string };

export function getFeedbackAddress(): string {
  return process.env.FEEDBACK_EMAIL_ADDRESS || "emilie.martindonati+thiga@gmail.com";
}

export function isGmailConfigured(): boolean {
  return Boolean(process.env.GMAIL_IMAP_USER && process.env.GMAIL_IMAP_APP_PASSWORD);
}

function htmlToText(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/li)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n");
}

export async function syncGmail({ force = false } = {}): Promise<EmailSyncResult> {
  if (!isGmailConfigured()) return { status: "not_configured" };

  const user = process.env.GMAIL_IMAP_USER!;
  const address = getFeedbackAddress();
  const stateKey = `${user}:${address}`;
  const previous = await getEmailSyncState(stateKey);

  if (!force && previous && Date.now() - new Date(previous.lastSyncedAt).getTime() < MIN_INTERVAL_MS) {
    return { status: "skipped", lastSyncedAt: previous.lastSyncedAt };
  }

  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    // Google shows app passwords as "abcd efgh ijkl mnop": spaces aren't part of it.
    auth: { user, pass: process.env.GMAIL_IMAP_APP_PASSWORD!.replace(/\s+/g, "") },
    logger: false,
  });

  try {
    await client.connect();

    // "All Mail" (localised name, e.g. "[Gmail]/Tous les messages"), so filtered
    // or archived emails are found too. INBOX as a fallback.
    const mailboxes = await client.list();
    const mailbox = mailboxes.find((m) => m.specialUse === "\\All")?.path ?? "INBOX";

    const lock = await client.getMailboxLock(mailbox, { readOnly: true });
    try {
      if (!client.mailbox) throw new Error("Mailbox not opened");
      const uidValidity = Number(client.mailbox.uidValidity);
      const resume = previous && previous.uidValidity === uidValidity ? previous.lastUid : null;

      const found = await client.search(
        resume === null
          ? { gmraw: `to:${address} newer_than:${FIRST_SYNC_WINDOW}` }
          : { uid: `${resume + 1}:*`, gmraw: `to:${address}` },
        { uid: true },
      );
      // "n:*" always returns the last message, even if its uid is lower than n.
      const uids = (found || []).filter((uid) => resume === null || uid > resume).sort((a, b) => a - b).slice(0, MAX_MESSAGES_PER_RUN);

      const feedbacks: NewFeedback[] = [];
      if (uids.length > 0) {
        for await (const message of client.fetch(uids.join(","), { uid: true, source: true }, { uid: true })) {
          if (!message.source) continue;
          const parsed = await simpleParser(message.source);
          const from = parsed.from?.value[0];
          const feedback = fromEmail({
            messageId: parsed.messageId ?? null,
            uid: message.uid,
            uidValidity,
            fromName: from?.name || null,
            fromAddress: from?.address || null,
            subject: parsed.subject ?? null,
            text: parsed.text ?? (typeof parsed.html === "string" ? htmlToText(parsed.html) : null),
            date: parsed.date ?? null,
          });
          if (feedback) feedbacks.push(feedback);
        }
      }

      const { inserted } = await insertFeedbacks(feedbacks);
      const lastSyncedAt = new Date().toISOString();
      await saveEmailSyncState({
        mailbox: stateKey,
        uidValidity,
        // Nothing found on the first sync: start from the newest email, not from uid 1.
        lastUid: uids.length ? uids[uids.length - 1] : (resume ?? Number(client.mailbox.uidNext) - 1),
        lastSyncedAt,
      });
      return { status: "ok", fetched: uids.length, inserted, lastSyncedAt };
    } finally {
      lock.release();
    }
  } catch (error) {
    console.error("[gmail sync]", error);
    const authFailed = error instanceof Error && /auth|credentials|invalid/i.test(`${error.message} ${(error as { responseText?: string }).responseText ?? ""}`);
    return {
      status: "error",
      message: authFailed
        ? "Connexion à Gmail refusée : vérifiez GMAIL_IMAP_USER et le mot de passe d'application."
        : "La synchronisation Gmail a échoué. Nouvel essai à la prochaine minute.",
    };
  } finally {
    await client.logout().catch(() => client.close());
  }
}
