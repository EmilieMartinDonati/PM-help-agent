import { redirect } from "next/navigation";

/** Former address: the evaluations are now under Regroupement and RICE. */
export default function AnalysisEvaluationsRedirect() {
  redirect("/quality/grouping/evaluations");
}
