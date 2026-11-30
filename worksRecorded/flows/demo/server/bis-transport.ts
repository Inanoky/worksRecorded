import "server-only";

import { bisFetch } from "@/server/actions/BIS/TestBisEnv/relay";
import { DEMO_BIS_TEST_ORIGIN } from "../bis-settings";

export function fetchDemoBis(target: URL, init: RequestInit) {
	if (
		target.origin !== DEMO_BIS_TEST_ORIGIN ||
		target.username ||
		target.password
	)
		throw new Error("Nederīga testa BIS adrese.");
	const options: RequestInit = {
		...init,
		cache: "no-store",
		redirect: "error",
		signal: AbortSignal.timeout(15_000),
	};
	if (
		process.env.BIS_TEST_ENV_RELAY_URL &&
		process.env.BIS_TEST_ENV_RELAY_SECRET
	)
		return bisFetch(DEMO_BIS_TEST_ORIGIN, target.href, options, {
			logPayload: false,
		});
	return fetch(target, options);
}
