import type { Metadata } from "next";
import { DEMO_PROJECT_NAME } from "@/flows/demo/constants";

export const metadata: Metadata = {
	title: DEMO_PROJECT_NAME,
	robots: { index: false, follow: false },
	alternates: { canonical: "/demo", languages: {} },
};

export default function DemoPage() {
	return null;
}
