import { redirect } from "next/navigation";

/** Former address: the versioned evaluations are the analysis'. */
export default function EvaluationsRedirect() {
  redirect("/quality/grouping/evaluations");
}
