import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { initialApprovals, processApproval, review } from "./approvals";
import { deliveries, invoices } from "./deliveries";
import { currentView, navigate } from "./navigation";
import { OzoluInvoices } from "./OzoluInvoices";

jest.mock("@/server/actions/tgem-invoice-approval-actions", () =>
	Object.fromEntries(
		[
			"submitTgemInvoiceForApproval",
			"decideTgemInvoiceApproval",
			"resetTgemInvoiceApprovalFlow",
			"saveTgemApprovalTemplate",
			"saveTgemWorkflowManagers",
		].map((name) => [
			name,
			async (...args: unknown[]) => {
				const { invokeLocalAction } = await import("./actions");
				return invokeLocalAction("", name, args);
			},
		]),
	),
);

let store: typeof import("./store");
const previous = globalThis.structuredClone;
beforeAll(async () => {
	globalThis.structuredClone = (value) => JSON.parse(JSON.stringify(value));
	store = await import("./store");
});
afterAll(() => {
	globalThis.structuredClone = previous;
	localStorage.clear();
});
function Demo() {
	const data = useSyncExternalStore(store.subscribe, store.getData);
	return <OzoluInvoices data={data} />;
}
test("every invoiced material is counted exactly once", () => {
	const costs = store.getData().snapshot.forma2.data.clientCosts;
	const items = deliveries(costs).filter((l) => l.invoiceId);
	const list = invoices(costs);
	expect(list.length).toBeGreaterThan(1);
	expect(list.flatMap((i) => i.lines.map((l) => l.id)).sort()).toEqual(
		items.map((i) => i.id).sort(),
	);
	expect(list.reduce((s, i) => s + i.cents, 0)).toEqual(
		items.reduce((s, i) => s + (i.cents ?? 0), 0),
	);
});
test("send back, correct, approve all steps and return to the list", async () => {
	navigate("invoices");
	render(<Demo />);
	fireEvent.click(screen.getByText("OM-2026-114"));
	expect(currentView()).toBe("invoices");
	fireEvent.click(screen.getByText("Sākt apstiprināšanas ceļu"));
	fireEvent.click(await screen.findByText("Pieprasīt labojumus"));
	await screen.findByText("Norādiet labojumu vai noraidīšanas iemeslu.");
	fireEvent.change(screen.getByLabelText("Komentārs"), {
		target: { value: "Pārbaudīt nomas periodu" },
	});
	fireEvent.click(screen.getByText("Pieprasīt labojumus"));
	fireEvent.click(await screen.findByText("Sākt jaunu apstiprināšanas kārtu"));
	for (const name of ["Jānis Ozols", "Anna Liepa", "Mārtiņš Kalns"]) {
		await screen.findByText(`Lēmumu pieņemat kā ${name}.`);
		await waitFor(() =>
			expect(screen.getByText("Apstiprināt un nodot tālāk")).toBeEnabled(),
		);
		fireEvent.click(screen.getByText("Apstiprināt un nodot tālāk"));
	}
	await screen.findByText("Apstiprināšana pabeigta");
	expect(screen.getByText("Pārbaudīt nomas periodu")).toBeInTheDocument();
	fireEvent.click(screen.getByText("Visi rēķini"));
	expect(screen.getAllByText("Apstiprināts")).toHaveLength(1);
	const saved = JSON.parse(
		localStorage.getItem("worksrecorded:ozolu:client:v4") ?? "{}",
	);
	expect(Object.values(saved.approvals.records)).toMatchObject([
		{ status: "approved", approvalRound: 2 },
	]);
});
test("route setup saves for new reviews", async () => {
	navigate("invoices");
	render(<Demo />);
	fireEvent.click(screen.getByText("Apstiprināšanas plūsma"));
	fireEvent.change(screen.getByLabelText("Apstiprinātājs 1"), {
		target: { value: "ozolu-supervisor" },
	});
	fireEvent.click(screen.getByText("Saglabāt apstiprināšanas plūsmu"));
	await screen.findByText("Apstiprināšanas plūsma saglabāta");
	fireEvent.click(screen.getByText("Visi rēķini"));
	const next = invoices(store.getData().snapshot.forma2.data.clientCosts).find(
		(i) => i.number !== "OM-2026-114",
	);
	if (!next) throw Error("Expected another invoice");
	fireEvent.click(screen.getByText(next.number));
	fireEvent.click(screen.getByText("Sākt apstiprināšanas ceļu"));
	await screen.findByText("Lēmumu pieņemat kā Andris Eglītis.");
});
test("reject, reset and restart preserve earlier decisions", () => {
	const state = initialApprovals();
	const invoiceCaseId = "test";
	processApproval(state, { invoiceCaseId, decision: "submit" });
	processApproval(state, {
		invoiceCaseId,
		decision: "reject",
		comment: "Dublikāts",
	});
	const first = review(state, invoiceCaseId);
	expect(first.status).toBe("rejected");
	processApproval(state, {
		invoiceCaseId,
		decision: "reset",
		expectedUpdatedAt: first.updatedAt,
	});
	processApproval(state, { invoiceCaseId, decision: "submit" });
	expect(first.approvalSteps.map((s) => s.status)).toEqual([
		"rejected",
		"cancelled",
		"cancelled",
		"current",
		"waiting",
		"waiting",
	]);
});

test("the EUR approval threshold applies to this invoice and preserves the earlier round", () => {
	const state = initialApprovals();
	const template = state.setup.template;
	if (!template) throw Error("Missing route");
	template.steps[2].minimumInvoiceTotal = "1000.00";
	processApproval(state, { invoiceCaseId: "below", decision: "submit" }, 99999);
	processApproval(state, { invoiceCaseId: "at", decision: "submit" }, 100000);
	expect(review(state, "below").approvalSteps).toHaveLength(2);
	expect(review(state, "at").approvalSteps).toHaveLength(3);
	expect(review(state, "at").approvalSteps[2].thresholdCurrency).toBe("EUR");
	for (const step of template.steps) step.minimumInvoiceTotal = "1000.00";
	expect(() =>
		processApproval(state, { invoiceCaseId: "empty", decision: "submit" }, 100),
	).toThrow("summai");
	expect(review(state, "empty").approvalRound).toBe(0);
});
