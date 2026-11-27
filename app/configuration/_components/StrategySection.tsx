"use client";

import { useCallback, useRef, useState, useTransition } from "react";
import { saveStrategyAction } from "../strategy-actions";
import { parseDomains, type ProductStrategy } from "../_lib/strategy";
import { useSpeechRecognition } from "../_lib/use-speech-recognition";

const FIELD = "w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900";
const CARD = "rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950";

const EXAMPLE_STRATEGY =
  "Sur les six prochains mois, on veut devenir l'outil de référence des agences qui travaillent avec leurs clients. Priorité à la collaboration avec l'extérieur : inviter clients et prestataires sur un projet sans leur ouvrir tout l'espace. Les tâches restent le cœur du produit, on doit les fiabiliser : récurrence, dépendances, rappels. On veut aussi réduire la friction à l'arrivée avec les intégrations Slack, Google Agenda et l'import depuis Trello ou Asana. Le mode sombre et la personnalisation visuelle ne sont pas une priorité.";

/** Customers of the demo feedbacks (they ask for recurring tasks, Teams, mobile…). */
const EXAMPLE_PREMIUM = ["industrie-lefevre.fr", "brun-compta.fr", "logistique-faure.fr", "petitjean-group.com"];

type Save = (patch: Partial<ProductStrategy>) => Promise<{ ok: true; value: ProductStrategy } | { ok: false; error: string }>;

const save: Save = (patch) => saveStrategyAction(patch).catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function StrategyCard({ initial }: { initial: ProductStrategy }) {
  const [saved, setSaved] = useState({ text: initial.strategy, period: initial.periodStart ?? currentMonth() });
  const [text, setText] = useState(saved.text);
  const [period, setPeriod] = useState(saved.period);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; message: string } | null>(null);
  const [pending, start] = useTransition();
  const appendDictation = useCallback((chunk: string) => setText((prev) => (prev.trim() ? `${prev.trimEnd()} ${chunk}` : chunk)), []);
  const speech = useSpeechRecognition({ lang: "fr-FR", onFinalTranscript: appendDictation });

  const [y, m] = period.split("-").map(Number);
  const startLabel = new Date(y!, m! - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const end = new Date(y!, m! - 1 + 5, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const dirty = text.trim() !== saved.text.trim() || period !== saved.period;

  const submit = () =>
    start(async () => {
      if (speech.isListening) speech.stop();
      const result = await save({ strategy: text, periodStart: period });
      if (!result.ok) return setStatus({ kind: "error", message: result.error });
      const textChanged = result.value.strategy !== saved.text.trim();
      setSaved({ text: result.value.strategy, period: result.value.periodStart ?? period });
      setText(result.value.strategy);
      setStatus({
        kind: "ok",
        message: textChanged
          ? result.value.strategy
            ? "Stratégie enregistrée. L'agent réévalue l'alignement des évolutions."
            : "Stratégie effacée : l'alignement n'est plus évalué."
          : "Enregistré.",
      });
    });

  return (
    <section aria-labelledby="strategy-title" className={CARD}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="strategy-title" className="text-lg font-semibold">
            Stratégie des six prochains mois
          </h2>
          <p className="text-sm text-zinc-500">
            De {startLabel} à {end}. L&apos;agent d&apos;analyse s&apos;en sert pour noter l&apos;alignement de chaque évolution.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-zinc-500">
          Début
          <input type="month" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} className={`${FIELD} w-auto`} />
        </label>
      </div>

      <div className={`relative rounded-xl border ${speech.isListening ? "border-red-400 ring-2 ring-red-200 dark:ring-red-900" : "border-zinc-300 dark:border-zinc-700"}`}>
        <textarea
          value={speech.isListening && speech.interimTranscript ? `${text.trimEnd()} ${speech.interimTranscript}` : text}
          onChange={(e) => setText(e.target.value)}
          readOnly={speech.isListening}
          rows={9}
          maxLength={6000}
          aria-label="Stratégie des six prochains mois"
          placeholder="Où va le produit ces six prochains mois ? Pour quels clients ? Qu'est-ce qui n'est pas une priorité ?"
          className="w-full resize-y rounded-xl bg-white px-4 py-3 text-[15px] leading-relaxed outline-none dark:bg-zinc-900"
        />
        <div className="flex flex-wrap items-center gap-3 border-t border-zinc-200 px-3 py-2 dark:border-zinc-800">
          {speech.isSupported ? (
            <button
              type="button"
              onClick={speech.isListening ? speech.stop : speech.start}
              className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-white ${speech.isListening ? "animate-pulse bg-red-600" : "bg-sky-600 hover:bg-sky-700"}`}
            >
              <span aria-hidden="true">🎤</span>
              {speech.isListening ? "Arrêter la dictée" : "Dicter la stratégie"}
            </button>
          ) : (
            <span className="text-xs text-zinc-500">Dictée disponible sur Chrome, Edge et Safari.</span>
          )}
          {speech.isListening && <span className="text-xs text-red-600">J&apos;écoute… le texte s&apos;ajoute à la suite.</span>}
          {speech.error && <span className="text-xs text-red-600">{speech.error}</span>}
          {!text.trim() && !speech.isListening && (
            <button type="button" onClick={() => setText(EXAMPLE_STRATEGY)} className="text-xs font-medium text-zinc-500 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
              Utiliser un exemple
            </button>
          )}
          <span className="ml-auto text-xs text-zinc-400">{words} mots</span>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-end gap-3">
        {status && <span className={`mr-auto text-sm ${status.kind === "ok" ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}`}>{status.message}</span>}
        {dirty && (
          <button type="button" onClick={() => { setText(saved.text); setPeriod(saved.period); setStatus(null); }} className="text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
            Annuler
          </button>
        )}
        <button type="button" onClick={submit} disabled={!dirty || pending} className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
          {pending ? "Enregistrement…" : "Enregistrer la stratégie"}
        </button>
      </div>
    </section>
  );
}

function PremiumCard({ initial }: { initial: string[] }) {
  const [domains, setDomains] = useState<string[]>(initial);
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function persist(next: string[]) {
    const previous = domains;
    setDomains(next);
    start(async () => {
      const result = await save({ premiumDomains: next });
      if (!result.ok) {
        setDomains(previous);
        setNotice(result.error);
      } else setDomains(result.value.premiumDomains);
    });
  }

  function add(text: string) {
    const { valid, generic, invalid } = parseDomains(text);
    const fresh = valid.filter((d) => !domains.includes(d));
    if (fresh.length) persist([...domains, ...fresh].sort());
    const parts = [`${fresh.length} domaine${fresh.length > 1 ? "s" : ""} ajouté${fresh.length > 1 ? "s" : ""}`];
    if (valid.length - fresh.length) parts.push(`${valid.length - fresh.length} déjà présent${valid.length - fresh.length > 1 ? "s" : ""}`);
    if (generic.length) parts.push(`ignorés car webmail : ${generic.join(", ")}`);
    if (invalid.length) parts.push(`non reconnus : ${invalid.slice(0, 5).join(", ")}${invalid.length > 5 ? "…" : ""}`);
    setNotice(parts.join(" · "));
    setDraft("");
  }

  return (
    <section aria-labelledby="premium-title" className={CARD}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="premium-title" className="text-lg font-semibold">
            Clients premium <span className="text-base font-normal text-zinc-500">· {domains.length} domaine{domains.length > 1 ? "s" : ""}</span>
          </h2>
          <p className="text-sm text-zinc-500">Une demande envoyée depuis ces domaines pèse plus dans le Reach (réglage dans Agent → Analyse).</p>
        </div>
        <button type="button" onClick={() => fileRef.current?.click()} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
          Importer un CSV
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) add(await file.text());
            e.target.value = "";
          }}
        />
      </div>

      <div className="flex gap-2">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={2}
          placeholder="Collez des domaines ou des emails : acme.fr, jean@client.com…"
          className={`${FIELD} flex-1`}
        />
        <button type="button" onClick={() => add(draft)} disabled={!draft.trim()} className="self-end rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
          Ajouter
        </button>
      </div>
      {notice && <p className="mt-2 text-xs text-zinc-500">{notice}</p>}

      {domains.length > 0 ? (
        <ul className="mt-4 flex flex-wrap gap-2">
          {domains.map((d) => (
            <li key={d} className="flex items-center gap-1.5 rounded-full bg-amber-100 py-1 pl-3 pr-1.5 text-sm font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              @{d}
              <button type="button" aria-label={`Retirer ${d}`} disabled={pending} onClick={() => persist(domains.filter((x) => x !== d))} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-amber-200 dark:hover:bg-amber-900">
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-zinc-500">
          Aucun client premium : toutes les demandes pèsent autant.{" "}
          <button type="button" onClick={() => add(EXAMPLE_PREMIUM.join(" "))} className="font-medium text-zinc-600 hover:text-zinc-900 hover:underline dark:text-zinc-400 dark:hover:text-zinc-100">
            Utiliser un exemple
          </button>
        </p>
      )}
      <p className="mt-3 text-xs text-zinc-500">Reconnus sur les emails et les tickets Gorgias. Les avis Trustpilot n&apos;ont pas d&apos;adresse email.</p>
    </section>
  );
}

export default function StrategySection({ initial }: { initial: ProductStrategy }) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <StrategyCard initial={initial} />
      <PremiumCard initial={initial.premiumDomains} />
    </div>
  );
}
