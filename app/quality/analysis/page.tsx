import { redirect } from "next/navigation";

/** Former address: the reference set is now under Regroupement and RICE. */
export default function AnalysisRedirect() {
  redirect("/quality/grouping");
}
