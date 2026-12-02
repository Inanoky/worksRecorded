"use client";

import { useEffect, useState } from "react";
import { BisIntegrationCard } from "@/components/settings/BisIntegrationCard";
import { buttonVariants } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { DEMO_SETTINGS_PATH, type DemoBisSettings } from "../bis-settings";
import { DEMO_SITE_ID } from "../constants";

const endpoint = "/api/demo/bis/settings";
const testDescription =
	"Pieslēdziet BIS testa vidi un izvēlieties Test House būvdarbu kārtu Ozolu izmēģinājuma žurnālam.";
const productionDescription =
	"Pieslēdziet BIS un izvēlieties būvniecības lietu un būvdarbu kārtu. Ozolu parauga ieraksti paliek WorksRecorded.";
const oauthMessages: Record<string, string> = {
	connected:
		"BIS konts ir pieslēgts. Izvēlieties būvniecības lietu un būvdarbu kārtu.",
	error: "Neizdevās pieslēgt BIS. Mēģiniet vēlreiz.",
	unavailable: "BIS autorizācija pašlaik nav pieejama.",
};

async function loadSettings(signal?: AbortSignal): Promise<DemoBisSettings> {
	const response = await globalThis.fetch(endpoint, {
		cache: "no-store",
		signal,
	});
	if (!response.ok) throw new Error("Neizdevās ielādēt BIS iestatījumus.");
	return response.json();
}

export function OzoluProjectSettings({ onChange }: { onChange: () => void }) {
	const [settings, setSettings] = useState<DemoBisSettings | null>(null);
	const [message, setMessage] = useState("");
	useEffect(() => {
		const controller = new AbortController();
		const url = new URL(window.location.href);
		const status = url.searchParams.get("bis");
		if (status && Object.hasOwn(oauthMessages, status)) {
			setMessage(oauthMessages[status]);
			url.searchParams.delete("bis");
			url.searchParams.delete("message");
			window.history.replaceState(window.history.state, "", url);
		}
		void loadSettings(controller.signal)
			.then(setSettings)
			.catch((error: Error) => {
				if (!controller.signal.aborted) setMessage(error.message);
			});
		return () => controller.abort();
	}, []);

	const save = async (
		operation: "disconnect" | "selectCase" | "selectRound",
		formData: FormData,
	) => {
		setMessage("");
		const id =
			operation === "disconnect"
				? undefined
				: String(
						formData.get(
							operation === "selectCase"
								? "bisCaseId"
								: "bisConstructionRoundId",
						) ?? "",
					);
		try {
			const response = await globalThis.fetch(endpoint, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ operation, id }),
			});
			if (!response.ok) {
				const result = await response.json();
				throw new Error(result.error ?? "Neizdevās saglabāt BIS iestatījumus.");
			}
			onChange();
			setSettings(await loadSettings());
		} catch (error) {
			setMessage(
				error instanceof Error
					? error.message
					: "Neizdevās saglabāt BIS iestatījumus.",
			);
		}
	};
	const selectedCase = settings?.selectedCase;
	const selectedRound = settings?.selectedRound;
	const description =
		settings?.environment === "test" ? testDescription : productionDescription;
	return (
		<div className="mx-auto max-w-5xl">
			<h1 className="mb-4 text-2xl font-semibold">Projekta iestatījumi</h1>
			{settings?.access === "admin" && settings.canAuthorize ? (
				<BisIntegrationCard
					organizationLanguage="lv"
					siteId={DEMO_SITE_ID}
					isConnected={settings.connected}
					selectedCase={{
						id: selectedCase?.id ?? null,
						caseNumber: selectedCase?.caseNumber ?? null,
						name: selectedCase?.constructionName ?? null,
						stage: selectedCase?.stageName ?? null,
					}}
					selectedConstructionRound={{
						id: selectedRound?.id ?? null,
						name: selectedRound?.name ?? null,
						roundNumber: selectedRound?.roundNumber ?? null,
						status: selectedRound?.status ?? null,
					}}
					availableCases={settings.cases}
					availableConstructionRounds={settings.rounds}
					statusMessage={message || settings.message}
					hasManualAuthorizationCode={false}
					showManualAuthorizationInput={false}
					manualAuthorizeHref=""
					useHostedAuthorization
					hostedConnection={{
						href: "/api/demo/bis/connect",
						description,
						emptyCases:
							settings.environment === "test"
								? "Šim BIS testa kontam nav pieejama Test House lieta."
								: "Šim BIS kontam nav pieejamu būvniecības lietu.",
						disconnect: (data) => save("disconnect", data),
						assignCase: (data) => save("selectCase", data),
						selectRound: (data) => save("selectRound", data),
					}}
				/>
			) : (
				<Card>
					<CardHeader>
						<CardTitle>BIS integrācija</CardTitle>
						<CardDescription>{description}</CardDescription>
					</CardHeader>
					<CardContent className="space-y-3">
						<output className="block text-sm text-muted-foreground">
							{message ||
								(settings?.access === "signed-out"
									? "Pierakstieties ar pilnvaroto WorksRecorded kontu, lai pieslēgtu BIS."
									: settings?.access === "forbidden"
										? "Šim WorksRecorded kontam nav piekļuves Ozolu BIS integrācijai."
										: settings
											? "BIS autorizācija pašlaik nav pieejama."
											: "Ielādē BIS iestatījumus…")}
						</output>
						{settings?.access === "signed-out" ? (
							<a
								href={`/api/auth/login?post_login_redirect_url=${encodeURIComponent(DEMO_SETTINGS_PATH)}`}
								className={buttonVariants()}
							>
								Pierakstīties
							</a>
						) : null}
					</CardContent>
				</Card>
			)}
		</div>
	);
}
