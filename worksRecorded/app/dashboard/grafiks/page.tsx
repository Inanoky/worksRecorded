import { redirect } from "next/navigation";
import { ganttScope } from "@/flows/default-construction/backend/limeni-gantt";
import { requireUser } from "@/lib/utils/requireUser";

export const metadata = {
	title: "Grafiks | WorksRecorded",
	robots: { index: false, follow: false },
};

export default async function GrafiksPage() {
	const user = await requireUser();
	if (!(await ganttScope(user.id))) redirect("/dashboard");
	return null;
}
