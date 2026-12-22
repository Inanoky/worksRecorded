import type { Metadata } from "next";
import { LivePilot } from "@/flows/default-construction/worker-report/LivePilot";

export const metadata: Metadata = {
	title: "Līmeni · Darba atskaite",
	robots: { index: false, follow: false },
	referrer: "no-referrer",
};
export default function ReportPage() {
	return <LivePilot />;
}
