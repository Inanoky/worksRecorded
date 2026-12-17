import { performance } from "node:perf_hooks";
import { expect, type Page, test } from "@playwright/test";

const firstProject = process.env.PERF_SBSTOMME_SITE_A;
const secondProject = process.env.PERF_SBSTOMME_SITE_B;
const checkRequests = process.env.PERF_SBSTOMME_ASSERT_REQUESTS === "true";

async function waitForView(page: Page, view: "diary" | "forma2") {
	await page.waitForFunction((currentView) => {
		if (
			document.querySelector(
				`[data-performance-ready="sbstomme-${currentView}"]`,
			)
		)
			return true;
		if (document.querySelector(`[data-sbstomme-loading="${currentView}"]`))
			return false;
		return currentView === "diary"
			? [...document.querySelectorAll("label")].some((label) =>
					label.textContent?.includes("No datuma"),
				)
			: [...document.querySelectorAll("h1")].some(
					(heading) => heading.textContent?.trim() === "Forma 2",
				);
	}, view);
}

test("records the SB Stomme diary and Forma 2 requests across two projects", async ({
	browser,
	baseURL,
}, testInfo) => {
	test.skip(
		!baseURL || !firstProject || !secondProject,
		"Select two MyOrg SB Stomme projects for this benchmark.",
	);
	if (
		!baseURL ||
		!firstProject ||
		!secondProject ||
		firstProject === secondProject
	)
		throw new Error("Two different SB Stomme project ids are required.");

	const context = await browser.newContext({
		baseURL,
		storageState:
			process.env.PERF_AUTH_FILE ?? "playwright/.auth/performance-user.json",
	});
	try {
		const page = await context.newPage();
		const origin = new URL(baseURL).origin;
		const steps: {
			label: string;
			elapsedMs: number;
			requests: { method: string; path: string; kind: string }[];
		}[] = [];
		page.on("request", (request) => {
			const url = new URL(request.url());
			if (url.origin !== origin || !steps.length) return;
			const headers = request.headers();
			const kind =
				request.resourceType() === "document"
					? "document"
					: headers["next-action"]
						? "action"
						: headers.rsc || url.searchParams.has("_rsc")
							? "route"
							: url.pathname.startsWith("/api/")
								? "api"
								: null;
			if (kind)
				steps
					.at(-1)
					?.requests.push({
						method: request.method(),
						path: url.pathname,
						kind,
					});
		});
		async function measure(
			label: string,
			view: "diary" | "forma2",
			open: () => Promise<unknown>,
		) {
			const step: (typeof steps)[number] = {
				label,
				elapsedMs: 0,
				requests: [],
			};
			steps.push(step);
			const startedAt = performance.now();
			await open();
			await waitForView(page, view);
			step.elapsedMs = Math.round(performance.now() - startedAt);
		}

		const projectPath = (siteId: string) =>
			`/dashboard/sites/${encodeURIComponent(siteId)}`;
		await measure("diary-a", "diary", () =>
			page.goto(`${projectPath(firstProject)}/dashboard`),
		);
		await measure("forma2-a", "forma2", () =>
			page.getByRole("link", { name: "Forma 2", exact: true }).click(),
		);
		await measure("diary-a-return", "diary", () =>
			page.getByRole("link", { name: /^(Darbu žurnāls|Work diary)$/i }).click(),
		);
		await measure("diary-b", "diary", async () => {
			await page
				.getByRole("button", { name: /Mainīt projektu|Switch project/i })
				.click();
			await page
				.locator(
					`[role="menuitem"][href="${projectPath(secondProject)}/dashboard"]`,
				)
				.click();
			await expect(page).toHaveURL(
				`${baseURL.replace(/\/$/, "")}${projectPath(secondProject)}/dashboard`,
			);
		});
		await measure("forma2-b", "forma2", () =>
			page.getByRole("link", { name: "Forma 2", exact: true }).click(),
		);
		await testInfo.attach("sbstomme-requests", {
			body: JSON.stringify(steps, null, 2),
			contentType: "application/json",
		});
		for (const step of steps)
			console.log(
				`[SB Stomme] ${step.label} ${step.elapsedMs} ms ${JSON.stringify(step.requests)}`,
			);

		if (checkRequests) {
			for (const [stepIndex, siteId] of [
				[1, firstProject],
				[4, secondProject],
			] as const) {
				const { requests } = steps[stepIndex];
				expect(
					requests.filter(
						({ kind }) => kind === "route" || kind === "document",
					),
				).toHaveLength(0);
				expect(
					requests.filter(
						({ path }) =>
							path ===
							`/api/sites/${encodeURIComponent(siteId)}/sbstomme/forma2`,
					),
				).toHaveLength(1);
			}
			expect(
				steps[2].requests.filter(
					({ kind }) => kind === "route" || kind === "document",
				),
			).toHaveLength(0);
			if (steps[1].elapsedMs < 29_000)
				expect(
					steps[2].requests.filter(({ kind }) => kind === "action"),
				).toHaveLength(0);
		}
	} finally {
		await context.close();
	}
});
