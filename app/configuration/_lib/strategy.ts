import { hash } from "@/app/agent/_lib/rules";

/*
 * The product strategy for the next six months and the premium customers.
 * Pure helpers (no server-only), shared by the page, the store and the tests.
 */

export interface ProductStrategy {
  /** Free text, typed or dictated. */
  strategy: string;
  /** First month of the six-month period, YYYY-MM. null = current month. */
  periodStart: string | null;
  /** Email domains of premium customers, lower case, without "@". */
  premiumDomains: string[];
}

export const MAX_STRATEGY_LENGTH = 6000;
export const MAX_PREMIUM_DOMAINS = 500;

export const EMPTY_STRATEGY: ProductStrategy = { strategy: "", periodStart: null, premiumDomains: [] };

/** Webmail domains can't identify a customer company. */
export const GENERIC_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "outlook.fr", "hotmail.com", "hotmail.fr", "live.fr", "live.com", "msn.com",
  "yahoo.com", "yahoo.fr", "icloud.com", "me.com", "orange.fr", "free.fr", "sfr.fr", "laposte.net", "wanadoo.fr", "proton.me", "protonmail.com",
]);

const DOMAIN_RE = /^(?=.{3,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/;

/** Domains, emails or "*.domain" pasted or read from a CSV. */
export function parseDomains(text: string): { valid: string[]; generic: string[]; invalid: string[] } {
  const tokens = text
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((t) => t.replace(/^["']|["']$/g, "").replace(/^.*@/, "").replace(/^\*\./, "").trim())
    .filter(Boolean);
  const valid: string[] = [];
  const generic: string[] = [];
  const invalid: string[] = [];
  for (const token of new Set(tokens)) {
    if (GENERIC_DOMAINS.has(token)) generic.push(token);
    else if (DOMAIN_RE.test(token)) valid.push(token);
    else if (token !== "domain" && token !== "domaine" && token !== "email") invalid.push(token);
  }
  return { valid, generic, invalid };
}

export function cleanStrategy(input: ProductStrategy): ProductStrategy {
  return {
    strategy: input.strategy.trim().slice(0, MAX_STRATEGY_LENGTH),
    periodStart: input.periodStart && /^\d{4}-\d{2}$/.test(input.periodStart) ? input.periodStart : null,
    premiumDomains: [...new Set(parseDomains(input.premiumDomains.join(" ")).valid)].sort().slice(0, MAX_PREMIUM_DOMAINS),
  };
}

/** Changes when the strategy text changes: evolutions judged on another text are re-classified. */
export function strategyVersion(strategy: string): string | null {
  const text = strategy.trim().replace(/\s+/g, " ");
  return text ? hash(text) : null;
}

export function emailDomain(email: string | null): string | null {
  const domain = email?.toLowerCase().trim().split("@")[1];
  return domain || null;
}

export function isPremiumEmail(email: string | null, premiumDomains: readonly string[]): boolean {
  const domain = emailDomain(email);
  if (!domain) return false;
  // A subdomain of a premium domain counts too (paris.acme.fr for acme.fr).
  return premiumDomains.some((d) => domain === d || domain.endsWith(`.${d}`));
}
