import type { SlackMessage } from "@/lib/slack";
import type { CriticalReason } from "./triage-rules";
import type { Feedback } from "./types";

const SOURCE_LABEL: Record<Feedback["source"], string> = {
  email: "Email",
  trustpilot: "Trustpilot",
  gorgias: "Gorgias",
};

/** Slack mrkdwn: only &, < and > need escaping. */
function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function excerpt(text: string, max = 400): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export interface BugAlertContext {
  moduleName: string | null;
  feature: { name: string; criticity: number } | null;
  reason: CriticalReason;
  threshold: number;
  /** Public URL of the app, for the "Ouvrir dans l'app" button. */
  appUrl?: string | null;
  test?: boolean;
}

/** The dev-channel message for a critical bug (Slack Block Kit). */
export function buildBugAlert(feedback: Feedback, context: BugAlertContext): SlackMessage {
  const title = feedback.bugSummary ?? feedback.subject ?? "Bug critique signalé";
  const where = context.moduleName ?? "Module inconnu";
  const prefix = context.test ? "[TEST] " : "";
  const reason =
    context.reason === "blocking"
      ? "Bloquant : des utilisateurs ne peuvent plus travailler"
      : context.reason === "module_rule"
        ? "Règle de l'équipe : tout bug sur ce module est critique"
        : `Criticité ${context.feature?.criticity ?? "élevée"} ≥ ${context.threshold}`;
  const channel =
    feedback.source === "trustpilot" && feedback.rating
      ? `${SOURCE_LABEL[feedback.source]} · ${"★".repeat(feedback.rating)}${"☆".repeat(5 - feedback.rating)}`
      : SOURCE_LABEL[feedback.source];
  const author = [feedback.authorName, feedback.authorEmail].filter(Boolean).join(" · ") || "Anonyme";

  const buttons = [
    feedback.sourceUrl && { type: "button", text: { type: "plain_text", text: "Voir l'original" }, url: feedback.sourceUrl },
    context.appUrl && {
      type: "button",
      text: { type: "plain_text", text: "Ouvrir dans l'app" },
      url: `${context.appUrl.replace(/\/$/, "")}/issues`,
      style: "primary",
    },
  ].filter(Boolean);

  return {
    text: `${prefix}🚨 Bug critique · ${where} : ${title}`,
    blocks: [
      { type: "header", text: { type: "plain_text", text: `${prefix}🚨 Bug critique · ${where}`.slice(0, 150), emoji: true } },
      { type: "section", text: { type: "mrkdwn", text: `*${escape(title)}*` } },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*Pourquoi critique*\n${escape(reason)}` },
          { type: "mrkdwn", text: `*Fonctionnalité*\n${escape(context.feature?.name ?? "Non identifiée")}` },
          { type: "mrkdwn", text: `*Canal*\n${escape(channel)}` },
          { type: "mrkdwn", text: `*Client*\n${escape(author)}` },
        ],
      },
      { type: "section", text: { type: "mrkdwn", text: `>${escape(excerpt(feedback.body))}` } },
      ...(buttons.length ? [{ type: "actions", elements: buttons }] : []),
      {
        type: "context",
        elements: [{ type: "mrkdwn", text: "Les autres signalements sur ce module dans l'heure seront regroupés avec celui-ci dans l'app." }],
      },
    ],
  };
}
