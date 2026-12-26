import {
	actKey,
	type FimaActReference,
	type FimaActRow,
	type FimaActSetting,
	type FimaActsData,
} from "@/lib/fima/act-register";
import { fimaStatuses } from "@/lib/fima/diary-collaboration";
import {
	DEMO_SITE_ID as siteId,
	DEMO_PROJECT_NAME as siteName,
} from "../constants";
import { getData, type LocalData, saveActSetting } from "./store";

const registers = [
	{
		number: 3,
		status: "draft",
		date: "2026-11-20",
		title: "Ventilācijas sistēmas pārbaude",
		works: [4067, 4162],
	},
	{
		number: 2,
		status: "approving",
		date: "2026-11-19",
		title: "Grīdas hidroizolācijas pieņemšana",
		works: [4064],
	},
	{
		number: 1,
		status: "approved",
		date: "2026-11-17",
		title: "Grīdas betonēšanas darbi",
		works: [4059, 4060],
	},
];
const caseId = "ozolu";
const collection = "acceptance_acts";
type Work = Pick<
	FimaActRow["records"][number],
	"id" | "Location" | "Works" | "Works_Custom_1" | "Units" | "fimaNumber"
> & { Date: string | Date | null; Amounts: string | number | null };

export function ozoluActs(data: LocalData): FimaActsData {
	const diary: Work[] = data.snapshot.diary.rows;
	const choices = registers.map((act) => ({
		siteId,
		siteName,
		caseId,
		collection,
		id: `ozolu-${act.number}`,
		number: `OZ-AKT-${String(act.number).padStart(3, "0")}`,
		date: act.date,
		status: act.status,
		title: act.title,
		url: "/demo#diary?tab=acts",
	}));
	const rows = choices.map((choice, index): FimaActRow => {
		const act = registers[index];
		const key = actKey(collection, choice.id);
		const setting = data.actSettings?.[key] ?? {
			number: act.number,
			revision: 0,
			examples: [],
			history: [],
		};
		const records = diary
			.filter(
				(row) => row.fimaNumber !== null && act.works.includes(row.fimaNumber),
			)
			.map(
				({
					id,
					Date: date,
					Works,
					Location,
					Works_Custom_1,
					Amounts,
					Units,
					fimaNumber,
				}) => ({
					id,
					Date: date instanceof Date ? date.toISOString() : date,
					Works,
					Location,
					Works_Custom_1,
					Units,
					fimaNumber,
					Amounts: Amounts == null || Amounts === "" ? null : Number(Amounts),
					BISId: `oz-${id}`,
					bisStatus: null,
					fimaBisRecords: [],
				}),
			);
		const works = records.map((record) => ({
			id: record.BISId,
			quantity: record.Amounts,
		}));
		const locations = new Set(records.map((r) => r.Location));
		const sheets: { name: string; location: string }[] =
			data.snapshot.index.drawings;
		return {
			local: true,
			key,
			siteId,
			collection,
			id: choice.id,
			number: choice.number,
			date: choice.date,
			title: choice.title,
			status: choice.status,
			localNumber: choice.number,
			checkedAt: null,
			setting,
			records,
			works,
			plannedWorks: works,
			examples: choices.filter((item) =>
				setting.examples.some((ref) => ref.id === item.id),
			),
			projectPageIds: sheets
				.filter((sheet) => locations.has(sheet.location))
				.map((s) => s.name),
			attachmentIds: [],
		};
	});
	return {
		local: true,
		siteId,
		siteName,
		caseId,
		checkedAt: null,
		choices,
		rows,
		references: rows.map(
			({ id, collection, siteId, works, plannedWorks, records }) => ({
				local: true,
				id,
				collection,
				siteId,
				caseId,
				works,
				plannedWorks,
				records,
			}),
		),
	};
}

function lookup(ref: Omit<FimaActReference, "caseId">) {
	const row = ozoluActs(getData()).rows.find(
		(item) =>
			ref.siteId === siteId &&
			ref.collection === collection &&
			item.id === ref.id,
	);
	if (!row) throw Error("Akts nav atrasts.");
	return row;
}
type Change = Parameters<
	typeof import("@/server/actions/fima-acts").saveFimaActSettings
>[0];
function save(input: Change) {
	const { key, setting } = lookup(input);
	if (setting.history.some((e) => e.requestId === input.requestId))
		return setting;
	if (setting.revision !== input.expectedRevision)
		throw Error("Akts ir mainīts. Atjaunojiet datus.");
	const examples =
		input.kind === "examples" ? input.examples : setting.examples;
	let text = "";
	if (input.kind === "examples") {
		text =
			examples
				.map((ref) => {
					const target = lookup(ref);
					if (
						ref.caseId !== caseId ||
						target.key === key ||
						!["approved", "approving"].includes(target.status)
					)
						throw Error("Akts nav pieejams salīdzināšanai.");
					return target.number;
				})
				.join(", ") || "Bez parauga";
	} else if (input.kind === "status") {
		text =
			(setting.status ? fimaStatuses[setting.status] : "Nav atzīmes") +
			" → " +
			(input.status ? fimaStatuses[input.status] : "Nav atzīmes");
	} else {
		text = input.text.trim();
		if (!text || text.length > 4000)
			throw Error("Norādiet komentāru līdz 4000 rakstzīmēm.");
	}
	const next: FimaActSetting = {
		...setting,
		examples,
		revision: setting.revision + 1,
		status: input.kind === "status" ? input.status : setting.status,
		history: [
			...setting.history,
			{
				kind: input.kind,
				text,
				id: crypto.randomUUID(),
				requestId: input.requestId,
				at: new Date().toISOString(),
				actorId: "ozolu-user",
				actorName: "Projekta vadītājs",
			},
		],
	};
	saveActSetting(key, next);
	return next;
}
export const ozoluActActions = {
	getFimaActsForSite: () => ozoluActs(getData()),
	getFimaActSetting: (ref: Omit<FimaActReference, "caseId">) =>
		lookup(ref).setting,
	saveFimaActSettings: save,
};
