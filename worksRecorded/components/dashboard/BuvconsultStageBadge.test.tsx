import { render } from "@testing-library/react";
import { money, total } from "@/flows/demo/client/offer";
import { DEMO_ORGANIZATION_ID, DEMO_SITE_ID } from "@/flows/demo/constants";
import {
	BuvconsultProjectAmount,
	BuvconsultStageBadge,
	buvconsultProjectStage,
} from "./BuvconsultStageBadge";

const org = "b43abb39-2ab6-4df4-8b1e-6a010b7dec70";
const site = { id: "project-a", organizationId: org };
const demo = { id: DEMO_SITE_ID, organizationId: DEMO_ORGANIZATION_ID };

test("only Buvconsult sees stages on its projects and the Ozolu card", () => {
	expect(buvconsultProjectStage(null, site)).toBeNull();
	expect(buvconsultProjectStage("other", site)).toBeNull();
	expect(
		buvconsultProjectStage(org, { ...site, organizationId: "other" }),
	).toBeNull();
	expect(buvconsultProjectStage(org, { ...demo, id: "not-ozolu" })).toBeNull();
	expect(buvconsultProjectStage("other", demo)).toBeNull();
	expect(buvconsultProjectStage(org, demo)).toBeTruthy();
});

test("each project has one stable Latvian badge independent of list order", () => {
	const badges = Array.from(
		{ length: 50 },
		(_, i) => buvconsultProjectStage(org, { ...site, id: String(i) })?.label,
	);
	expect(new Set(badges)).toEqual(
		new Set(["Pārdošana", "Būvniecība", "Garantija"]),
	);
	const stage = buvconsultProjectStage(org, { ...site, id: "7" });
	if (!stage) throw Error("missing stage");
	const { container } = render(<BuvconsultStageBadge stage={stage} />);
	expect(container.textContent).toBe(badges[7]);
});

test("sample amounts are stable per Buvconsult project while Ozolu matches the offer", () => {
	const amount = buvconsultProjectStage(org, site)?.amountCents;
	expect(amount).toBeGreaterThan(0);
	expect(buvconsultProjectStage(org, { ...site })?.amountCents).toBe(amount);
	expect(
		buvconsultProjectStage(org, { ...site, id: "project-b" })?.amountCents,
	).not.toBe(amount);
	const ozolu = buvconsultProjectStage(org, demo);
	if (!ozolu) throw Error("Missing Ozolu card");
	expect(ozolu.amountCents).toBe(total);
	const { container } = render(
		<BuvconsultProjectAmount cents={ozolu.amountCents} />,
	);
	expect(container.textContent).toContain(money(total));
	expect(container.textContent).toContain("Projekta summa");
	expect(container.textContent).not.toMatch(/paraug|demo|test/i);
});
