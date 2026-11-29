import { redirect } from "next/navigation";

/**
 * Former address: the corrections are the analysis'.
 * The redirect itself is in next.config.ts (it keeps ?demo=1); reading
 * searchParams here would block the prerendering (Cache Components).
 */
export default function CorrectionsRedirect() {
  redirect("/quality/rice/corrections");
}
