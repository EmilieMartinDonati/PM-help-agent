import type {
  GroupingEntry,
  JournalAction,
  JournalEntry,
  JournalField,
} from "./corrections-analysis";

/*
 * Provisional: a made-up journal, to see what Qualité → Regroupement / RICE → Corrections looks
 * like with months of use (?demo=1, dev mode). Deterministic: the same
 * picture on each load. Never stored.
 */

const TITLES = [
  "Export des rapports en Excel et PDF",
  "Application mobile",
  "Mode hors-ligne",
  "Intégration Microsoft Teams",
  "Tâches récurrentes",
  "Chemin critique dans le Gantt",
  "Résumé quotidien des notifications",
  "Mode sombre",
  "Import depuis Trello et Asana",
  "Synchronisation avec Google Calendar",
  "Automatisations (règles « si… alors… »)",
  "Droits plus fins pour les invités",
  "Intégration Slack",
  "Tableau de bord client en lecture seule",
  "Dupliquer un projet",
  "Suivi du temps par tâche",
  "Champs personnalisés",
  "Rappels d'échéance par SMS",
];

/** The biases the agent would have: what the PO corrects, from what to what, how often. */
const PATTERNS: {
  field: JournalField;
  from: string;
  to: string;
  weight: number;
}[] = [
  { field: "effort", from: "S", to: "M", weight: 9 },
  { field: "effort", from: "M", to: "L", weight: 7 },
  { field: "effort", from: "S", to: "L", weight: 3 },
  { field: "effort", from: "M", to: "XL", weight: 2 },
  { field: "impact", from: "1", to: "2", weight: 6 },
  { field: "impact", from: "2", to: "1", weight: 3 },
  { field: "impact", from: "0.5", to: "2", weight: 2 },
  { field: "confidence", from: "1", to: "0.8", weight: 5 },
  { field: "confidence", from: "0.8", to: "0.5", weight: 2 },
  { field: "alignment", from: "neutral", to: "aligned", weight: 4 },
  { field: "alignment", from: "aligned", to: "neutral", weight: 2 },
  { field: "alignment", from: "unjudged", to: "off", weight: 1 },
  { field: "reach", from: "", to: "40", weight: 3 },
  { field: "frequency", from: "unknown", to: "weekly", weight: 3 },
  { field: "blocking", from: "comfort", to: "workaround", weight: 2 },
];

const DAY = 24 * 60 * 60 * 1000;

/** Small deterministic generator (mulberry32). */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function demoJournal(
  now: number,
  days = 60,
): { journal: JournalEntry[]; groupings: GroupingEntry[] } {
  const rand = random(42);
  const pick = <T>(items: T[]) => items[Math.floor(rand() * items.length)]!;
  const weighted = () => {
    const total = PATTERNS.reduce((s, p) => s + p.weight, 0);
    let r = rand() * total;
    return PATTERNS.find((p) => (r -= p.weight) < 0) ?? PATTERNS[0]!;
  };
  const journal: JournalEntry[] = [];
  for (let d = days - 1; d >= 0; d--) {
    const date = new Date(now - d * DAY);
    const weekend = [0, 6].includes(date.getUTCDay());
    // More work after an analysis wave, little at weekends; the agent gets better over time.
    const wave = 1 + Math.sin((d / days) * Math.PI * 3) * 0.6;
    const count = weekend
      ? rand() < 0.3
        ? 1
        : 0
      : Math.round(rand() * 4 * wave * (0.6 + (d / days) * 0.8));
    for (let k = 0; k < count; k++) {
      const p = weighted();
      const title = pick(TITLES);
      const at = new Date(
        date.getTime() - Math.floor(rand() * 8) * 60 * 60 * 1000,
      ).toISOString();
      const base = {
        evolutionId: `demo-${title}`,
        evolutionTitle: title,
        field: p.field,
        aiValue: p.from || null,
        previousValue: p.from || null,
        model: "groq/openai/gpt-oss-120b",
        createdAt: at,
      };
      const roll = rand();
      const action: JournalAction =
        roll < 0.06
          ? "revert"
          : roll < 0.12
            ? "keep"
            : roll < 0.15
              ? "auto_cleared"
              : "edit";
      // A revert or a keep follows an edit of the same value.
      if (action !== "edit")
        journal.push({
          ...base,
          action: "edit",
          newValue: p.to,
          createdAt: new Date(Date.parse(at) - 3600_000).toISOString(),
        });
      journal.push({
        ...base,
        action,
        newValue: action === "revert" ? p.from || null : p.to,
      });
      // Different evolutions: the same title is not corrected twice on the same value.
      base.evolutionId += `-${d}-${k}`;
      journal.at(-1)!.evolutionId = base.evolutionId;
      if (action !== "edit") journal.at(-2)!.evolutionId = base.evolutionId;
    }
  }
  journal.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const groupings: GroupingEntry[] = [
    {
      action: "split",
      before: [{ title: "Notifications", requests: 9 }],
      after: [
        { title: "Résumé quotidien des notifications", requests: 6 },
        { title: "Notifications en double", requests: 3 },
      ],
      recomputed: true,
      createdAt: new Date(now - 2 * DAY).toISOString(),
    },
    {
      action: "merge",
      before: [
        { title: "Export Excel", requests: 4 },
        { title: "Export des rapports en PDF", requests: 3 },
      ],
      after: [{ title: "Export des rapports en Excel et PDF", requests: 7 }],
      recomputed: true,
      createdAt: new Date(now - 6 * DAY).toISOString(),
    },
    {
      action: "split",
      before: [{ title: "Intégrations", requests: 11 }],
      after: [
        { title: "Intégration Slack", requests: 5 },
        { title: "Intégration Microsoft Teams", requests: 6 },
      ],
      recomputed: false,
      createdAt: new Date(now - 15 * DAY).toISOString(),
    },
    {
      action: "merge",
      before: [
        { title: "Agenda", requests: 2 },
        { title: "Synchronisation avec Google Calendar", requests: 5 },
      ],
      after: [{ title: "Synchronisation avec Google Calendar", requests: 7 }],
      recomputed: true,
      createdAt: new Date(now - 31 * DAY).toISOString(),
    },
  ];
  return { journal, groupings };
}
