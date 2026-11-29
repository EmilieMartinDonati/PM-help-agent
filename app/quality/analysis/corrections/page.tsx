import { redirect } from "next/navigation";

/** Former address: the corrections of the RICE (the grouping ones are under Regroupement). */
export default async function AnalysisCorrectionsRedirect({ searchParams }: { searchParams: Promise<{ demo?: string }> }) {
  const { demo } = await searchParams;
  redirect(`/quality/rice/corrections${demo === "1" ? "?demo=1" : ""}`);
}
