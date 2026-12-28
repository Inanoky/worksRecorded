import { useMemo, useSyncExternalStore } from "react";
import { DEMO_SITE_ID } from "../constants";
import { approvalPeople } from "./approvals";
import fixture from "./fixture.json";
import { baseScope, proposal } from "./offer";

export type Member = { id: string; name: string; role: string; email: string };
type OfferComment = {
	id: string;
	author: string;
	created: string;
	text: string;
	replyTo?: string;
};
const firstComments: OfferComment[] = [
	{
		id: "scope",
		author: "Jānis Ozols",
		created: "2026-10-12T08:20:00.000Z",
		text: "Vai logiem L-01 un L-02 rēķinām gan iekšējās, gan ārējās palodzes?",
	},
	{
		id: "scope-answer",
		author: "Ilze Krūmiņa",
		created: "2026-10-12T09:05:00.000Z",
		text: "Jā, abiem tipiem. Iekšpusē paredzētas PVC palodzes, ārpusē skārda palodzes. Katram veidam kopā 27,6 m.",
		replyTo: "scope",
	},
];
export type ProjectDetails = {
	comments: OfferComment[];
	sales: typeof proposal;
	team: Member[];
	handover: { managerId: string; date: string; sales: typeof proposal } | null;
};

const workers: Member[] = fixture.workers.map((w) => ({
	id: w.id,
	name: `${w.name} ${w.surname}`,
	role: "Strādnieks",
	email: "",
}));
export const directory: Member[] = [
	...workers,
	...approvalPeople
		.filter((person) => !workers.some((worker) => worker.name === person.name))
		.map((person) => ({ ...person, email: "" })),
];

const key = `worksrecorded:${DEMO_SITE_ID}:project:v1`;
const legacyKey = `worksrecorded:${DEMO_SITE_ID}:sales:v1`;
const empty: ProjectDetails = {
	sales: proposal,
	comments: firstComments,
	team: workers,
	handover: null,
};
function read() {
	try {
		return localStorage.getItem(key) ?? localStorage.getItem(legacyKey);
	} catch {
		return null;
	}
}
function parse(raw: string | null): ProjectDetails {
	if (!raw) return empty;
	try {
		const value = JSON.parse(raw);
		const sales = value.sales ?? value;
		const merged = { ...proposal };
		for (const k of Object.keys(proposal) as (keyof typeof proposal)[]) {
			if (typeof sales[k] === "string") merged[k] = sales[k];
		}
		if (merged.scope === baseScope) merged.scope = proposal.scope;
		const handover = value.handover;
		if (handover?.sales?.scope === baseScope)
			handover.sales.scope = proposal.scope;
		return {
			sales: merged,
			comments: Array.isArray(value.comments)
				? value.comments.map(
						(comment: OfferComment) =>
							firstComments.find((entry) => entry.id === comment.id) ?? comment,
					)
				: firstComments,
			team: Array.isArray(value.team) ? value.team : workers,
			handover: value.handover
				? { ...value.handover, sales: { ...proposal, ...value.handover.sales } }
				: null,
		};
	} catch {
		return empty;
	}
}
function subscribe(notify: () => void) {
	window.addEventListener(key, notify);
	window.addEventListener("storage", notify);
	return () => {
		window.removeEventListener(key, notify);
		window.removeEventListener("storage", notify);
	};
}
export function useProjectDetails() {
	const raw = useSyncExternalStore(subscribe, read, () => null);
	return useMemo(() => parse(raw), [raw]);
}
function save(details: ProjectDetails) {
	localStorage.setItem(key, JSON.stringify(details));
	window.dispatchEvent(new Event(key));
}

export function addOfferComment(
	authorId: string,
	body: string,
	replyTo?: string,
) {
	const project = parse(read());
	const author = project.team.find((person) => person.id === authorId);
	if (!author) throw Error("Izvēlieties projekta dalībnieku.");
	const text = body.trim();
	if (!text || text.length > 3000)
		throw Error("Ievadiet komentāru līdz 3000 rakstzīmēm.");
	if (replyTo && !project.comments.some((c) => c.id === replyTo))
		throw Error("Sākotnējais komentārs nav atrasts.");
	save({
		...project,
		comments: [
			...project.comments,
			{
				id: crypto.randomUUID(),
				author: author.name,
				text,
				created: new Date().toISOString(),
				replyTo,
			},
		],
	});
}
export function projectManager(project: ProjectDetails) {
	return project.team.find(
		(person) => person.id === project.handover?.managerId,
	);
}
export function needsReview(project: ProjectDetails) {
	return Boolean(
		project.handover &&
			JSON.stringify(project.handover.sales) !== JSON.stringify(project.sales),
	);
}

export function saveSales(sales: typeof proposal) {
	if (
		!sales.start ||
		!sales.deadline ||
		sales.deadline < sales.start ||
		!Number.isInteger(Number(sales.warrantyMonths)) ||
		Number(sales.warrantyMonths) < 1 ||
		Number(sales.warrantyMonths) > 240
	)
		throw Error("Pārbaudiet darbu termiņus un garantijas periodu.");
	save({ ...parse(read()), sales });
}
export function saveMember(member: Member) {
	const project = parse(read());
	const name = member.name.trim().replace(/\s+/g, " ");
	const role = member.role.trim();
	if (!name || !role) throw Error("Norādiet vārdu un lomu.");
	if (
		project.team.some(
			(person) =>
				person.id !== member.id &&
				person.name.toLocaleLowerCase("lv") === name.toLocaleLowerCase("lv"),
		)
	)
		throw Error("Šī persona jau ir komandā.");
	const updated = { ...member, name, role, email: member.email.trim() };
	const team = project.team.some((p) => p.id === member.id)
		? project.team.map((p) => (p.id === member.id ? updated : p))
		: [...project.team, updated];
	save({ ...project, team });
}
export function removeMember(id: string) {
	const project = parse(read());
	if (project.handover?.managerId === id)
		throw Error("Vispirms sadaļā Pārdošana piešķiriet citu projekta vadītāju.");
	save({ ...project, team: project.team.filter((member) => member.id !== id) });
}

export const handoverChecks = [
	"Pārbaudīta pasūtītāja kontaktinformācija",
	"Saskaņots darbu apjoms un līguma summa",
	"Parakstīts līgums un pievienoti pielikumi",
	"Apstiprināti darbu termiņi un garantija",
	"Saskaņota norēķinu kārtība",
];
export function assignManager(
	managerId: string,
	checks: boolean[],
	reviewed: typeof proposal,
) {
	const project = parse(read());
	if (!handoverChecks.every((_, i) => checks[i]))
		throw Error("Pabeidziet pārbaudes sarakstu.");
	if (!project.team.some((person) => person.id === managerId))
		throw Error("Izvēlieties projekta vadītāju no komandas.");
	if (JSON.stringify(reviewed) !== JSON.stringify(project.sales))
		throw Error(
			"Pārdošanas dati ir mainījušies. Atveriet pārbaudes sarakstu vēlreiz.",
		);
	if (
		![
			reviewed.customer,
			reviewed.contact,
			reviewed.email,
			reviewed.scope,
			reviewed.terms,
		].every((value) => value.trim())
	)
		throw Error(
			"Aizpildiet pasūtītāja datus, darbu apjomu un apmaksas nosacījumus.",
		);
	save({
		...project,
		handover: { managerId, date: new Date().toISOString(), sales: reviewed },
	});
}

export const dateLabel = (date: string) =>
	date.slice(0, 10).split("-").reverse().join(".") + ".";
export function warrantyEnd(sales: typeof proposal) {
	const end = new Date(sales.deadline + "T00:00:00Z");
	const day = end.getUTCDate();
	end.setUTCMonth(end.getUTCMonth() + Number(sales.warrantyMonths) + 1, 0);
	end.setUTCDate(Math.min(day, end.getUTCDate()));
	return end.toISOString().slice(0, 10);
}
