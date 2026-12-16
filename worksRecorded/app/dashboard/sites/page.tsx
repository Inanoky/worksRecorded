import { redirect } from "next/navigation";
import { requireUser } from "@/lib/utils/requireUser";

export default async function SitesRoute() {
  await requireUser();
  redirect("/dashboard");
}
