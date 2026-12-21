import "dotenv/config";
import { parseArgs } from "node:util";
import { provisionSbStommeWhatsAppFlow } from "@/flows/sbstomme-construction/whatsapp-flow-provision";

async function main() {
	const { values } = parseArgs({
		options: {
			"waba-id": { type: "string" },
			"phone-number-id": { type: "string" },
			"endpoint-uri": { type: "string" },
			"create-draft": { type: "boolean" },
			darbinieks: { type: "boolean" },
			deviation: { type: "boolean" },
			inspection: { type: "boolean" },
			"connect-draft": { type: "string" },
			help: { type: "boolean", short: "h" },
		},
	});
	if (values.help) {
		console.log(
			"Usage: npx tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id <WABA_ID> [--darbinieks | --deviation | --inspection] [--phone-number-id <ID>] [--endpoint-uri <URL>] [--create-draft | --connect-draft <FLOW_ID>]",
		);
		return;
	}
	const wabaId = values["waba-id"] ?? process.env.SBSTOMME_WHATSAPP_WABA_ID;
	const phoneNumberId =
		values["phone-number-id"] ?? process.env.META_PHONE_NUMBER_ID;
	const accessToken = process.env.META_ACCESS_TOKEN;
	const draftId = values["connect-draft"];
	const appSecret = process.env.META_APP_SECRET?.trim();
	if (
		draftId !== undefined &&
		(!draftId || (!appSecret && !values.darbinieks))
	) {
		throw new Error(
			"Set --connect-draft to the existing draft ID and configure META_APP_SECRET.",
		);
	}
	if (!wabaId || !phoneNumberId || !accessToken) {
		throw new Error(
			"Set --waba-id or SBSTOMME_WHATSAPP_WABA_ID, META_PHONE_NUMBER_ID and META_ACCESS_TOKEN.",
		);
	}
	const result = await provisionSbStommeWhatsAppFlow({
		wabaId: wabaId.trim(),
		darbinieks: values.darbinieks,
		deviation: values.deviation,
		inspection: values.inspection,
		phoneNumberId: phoneNumberId.trim(),
		accessToken,
		graphVersion: process.env.META_GRAPH_API_VERSION?.trim() || undefined,
		endpointUri: values["endpoint-uri"],
		createDraft: values["create-draft"],
		connectDraft: draftId
			? { id: draftId, appSecret: appSecret ?? "" }
			: undefined,
	});
	console.log(JSON.stringify(result, null, 2));
	if (
		result.flow &&
		(result.flow.validation_errors.length > 0 ||
			!result.flow.json_version ||
			!result.flow.data_api_version)
	) {
		process.exitCode = 1;
	}
}

main().catch((error: unknown) => {
	console.error(
		error instanceof Error ? error.message : "Meta flow provisioning failed.",
	);
	process.exitCode = 1;
});
