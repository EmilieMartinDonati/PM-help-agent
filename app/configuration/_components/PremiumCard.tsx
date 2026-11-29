"use client";

import { useRef, useState, useTransition } from "react";
import { saveStrategyAction } from "../strategy-actions";
import { parseDomains, type ProductStrategy } from "../_lib/strategy";

/*
 * Premium customers (Configuration → Personas): the email domains whose
 * requests weigh more in the Reach. Stored with the strategy.
 */

const FIELD = "w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900";
const CARD = "rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950";

/** Customers of the demo feedbacks (they ask for recurring tasks, Teams, mobile…). */
const EXAMPLE_PREMIUM = ["industrie-lefevre.fr", "brun-compta.fr", "logistique-faure.fr", "petitjean-group.com"];

type Save = (patch: Partial<ProductStrategy>) => Promise<{ ok: true; value: ProductStrategy } | { ok: false; error: string }>;

const save: Save = (patch) => saveStrategyAction(patch).catch(() => ({ ok: false as const, error: "Impossible de joindre le serveur." }));

export default function PremiumCard({ initial }: { initial: string[] }) {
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
    </section>
  );
}
