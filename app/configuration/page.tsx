import { redirect } from "next/navigation";

/* The first step of Configuration is Repository. */
export default function ConfigurationPage() {
  redirect("/configuration/repository");
}
