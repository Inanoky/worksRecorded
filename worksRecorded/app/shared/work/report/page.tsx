import type { Metadata } from "next";
import { LivePilot } from "@/flows/default-construction/worker-report/LivePilot";

const title = "Līmeni Darba atskaite";
const path = "/shared/work/report";

export const metadata: Metadata = {
	title: { absolute: title },
	description: null,
	alternates: { canonical: path, languages: {} },
	openGraph: { title, url: path, type: "website", locale: "lv_LV" },
	twitter: { title, card: "summary_large_image" },
	robots: { index: false, follow: false },
	referrer: "no-referrer",
};
export default function ReportPage() {
	return <LivePilot />;
}
