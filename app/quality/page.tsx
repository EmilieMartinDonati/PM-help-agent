import { redirect } from "next/navigation";

/** Qualité opens on the first agent: Tri, its reference set. */
export default function QualityPage() {
  redirect("/quality/triage");
}
