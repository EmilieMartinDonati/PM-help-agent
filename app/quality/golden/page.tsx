import { redirect } from "next/navigation";

/** Former address of the reference set (needs and annotated feedbacks): now under Regroupement and RICE. */
export default function GoldenRedirect() {
  redirect("/quality/grouping");
}
