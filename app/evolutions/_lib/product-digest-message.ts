import type { SlackMessage } from "@/lib/slack";

/*
 * The evening digest for #product: what waits for the product owner. Pure,
 * for the tests. Sent only above a threshold (product-digest.ts).
 */

export interface ProductBacklog {
  /** Evolutions to study (accept or archive). */
  evolutionsToReview: number;
  /** RICE corrections the agent no longer agrees with ("à revoir"). */
  riceToReview: number;
  /** User stories written by the agent, not validated yet. */
  storiesToValidate: number;
  /** Requests not yet grouped by the agent: its work, not the PO's (shown, not counted). */
  pendingRequests: number;
}

/** What the PO has to validate: the agent's own backlog left out. */
export function waitingForProduct(backlog: ProductBacklog): number {
  return backlog.evolutionsToReview + backlog.riceToReview + backlog.storiesToValidate;
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function buildProductDigest(backlog: ProductBacklog, context: { threshold: number; appUrl?: string | null; test?: boolean }): SlackMessage {
  const total = waitingForProduct(backlog);
  const prefix = context.test ? "[TEST] " : "";
  const base = context.appUrl?.replace(/\/$/, "");
  const link = (path: string, text: string) => (base ? `<${base}${path}|${text}>` : text);
  const lines = [
    backlog.evolutionsToReview && `• ${link("/evolutions", plural(backlog.evolutionsToReview, "évolution à étudier", "évolutions à étudier"))}`,
    backlog.riceToReview && `• ${link("/evolutions", plural(backlog.riceToReview, "RICE à revoir", "RICE à revoir"))} : l'agent n'est plus d'accord avec une correction`,
    backlog.storiesToValidate && `• ${link("/user-stories", plural(backlog.storiesToValidate, "user story à valider", "user stories à valider"))}`,
  ].filter(Boolean);

  return {
    text: `${prefix}📋 ${total} éléments attendent le produit`,
    blocks: [
      { type: "header", text: { type: "plain_text", text: `${prefix}📋 ${plural(total, "élément attend", "éléments attendent")} le produit`, emoji: true } },
      { type: "section", text: { type: "mrkdwn", text: lines.join("\n") } },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `Récap du soir, envoyé au-delà de ${context.threshold} éléments en attente.${backlog.pendingRequests ? ` ${plural(backlog.pendingRequests, "demande client", "demandes clients")} en attente d'analyse par l'agent.` : ""}`,
          },
        ],
      },
      ...(base ? [{ type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: "Ouvrir les évolutions" }, url: `${base}/evolutions`, style: "primary" }] }] : []),
    ],
  };
}
