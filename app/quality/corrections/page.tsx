import { redirect } from "next/navigation";

/** Former address: the corrections are the analysis'. */
export default async function CorrectionsRedirect({
  searchParams,
}: {
  searchParams: Promise<{ demo?: string }>;
}) {
  const { demo } = await searchParams;
  redirect(`/quality/rice/corrections${demo === "1" ? "?demo=1" : ""}`);
}
