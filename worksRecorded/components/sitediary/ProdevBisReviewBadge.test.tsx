import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { toast } from "sonner";
import {
	defaultProdevBisReview,
	type ProdevBisReview,
	type ProdevBisReviewUpdate,
} from "@/lib/site-diary/prodev-bis-review";
import {
	getProdevBisReview,
	saveProdevBisReview,
} from "@/server/actions/prodev-bis-review";
import { ProdevBisReviewBadge } from "./ProdevBisReviewBadge";
import { useProdevBisReview } from "./useProdevBisReview";

jest.mock("@/server/actions/prodev-bis-review", () => ({
	getProdevBisReview: jest.fn(),
	saveProdevBisReview: jest.fn(),
}));
jest.mock("@/server/actions/fima-diary-collaboration", () => ({
	getFimaDiaryCollaboration: jest.fn(),
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn() } }));

const firstRow = { recordId: "record", groupId: "split-work" };
const splitRows = [firstRow, { recordId: "second-day", groupId: "split-work" }];

function Review({
	rows = [firstRow],
}: {
	rows?: { recordId: string; groupId?: string }[];
}) {
	const [states, setStates] = useState<Record<string, ProdevBisReview>>({});
	const { selectStatus, pendingFor } = useProdevBisReview((updates) => {
		setStates((current) => ({
			...current,
			...Object.fromEntries(
				updates.map(({ recordId, state }) => [recordId, state]),
			),
		}));
	});
	return rows.map((row) => {
		const target = { ...row, siteId: "site", state: states[row.recordId] };
		return (
			<ProdevBisReviewBadge
				key={row.recordId}
				state={target.state}
				pending={pendingFor(target)}
				onSelect={(status) => void selectStatus(target, status)}
			/>
		);
	});
}

beforeEach(() => jest.clearAllMocks());

it.each([
	["ready_for_approval", "Sūtīt uz apstiprināšanu"],
	["coordinate_with_prodev", "Saskaņot ar ProDev"],
] as const)(
	"offers and saves %s, defaulting to Nesūtīt",
	async (status, label) => {
		const saved = {
			version: 1,
			status,
			history: [
				{
					id: "51d11e4d-f40a-4c88-a2de-2d8466a0d8d8",
					actorId: "reviewer",
					actorName: "Testa lietotājs",
					at: "2026-11-26T10:00:00.000Z",
					from: "do_not_send" as const,
					to: status,
				},
			],
		};
		jest
			.mocked(saveProdevBisReview)
			.mockResolvedValue([{ recordId: "record", state: saved }]);
		render(<Review />);
		const trigger = screen.getByRole("combobox", {
			name: "Nosūtīšanas atzīme",
		});
		expect(trigger).toHaveTextContent("Nesūtīt");
		fireEvent.keyDown(trigger, { key: "Enter" });
		expect(
			screen.getAllByRole("option").map((item) => item.textContent),
		).toEqual([
			"Nesūtīt",
			"Sūtīt uz BIS",
			"Saskaņot ar ProDev",
			"Sūtīt uz apstiprināšanu",
		]);
		fireEvent.click(screen.getByRole("option", { name: label }));
		await waitFor(() =>
			expect(saveProdevBisReview).toHaveBeenCalledWith(
				expect.objectContaining({
					status,
					expectedVersion: 0,
					siteId: "site",
					recordId: "record",
				}),
			),
		);
		await waitFor(() => expect(trigger).toHaveTextContent(label));
		fireEvent.click(screen.getByRole("button", { name: "Atzīmju vēsture" }));
		expect(screen.getByText(`Nesūtīt → ${label}`)).toBeVisible();
		expect(screen.getByRole("dialog")).toHaveTextContent("Testa lietotājs");
	},
);

it("keeps both days busy and blocks a second save until the shared status is saved", async () => {
	const { promise, resolve } = Promise.withResolvers<ProdevBisReviewUpdate[]>();
	jest.mocked(saveProdevBisReview).mockReturnValueOnce(promise);
	render(<Review rows={[...splitRows, { recordId: "unrelated" }]} />);
	const [first, second, unrelated] = screen.getAllByRole("combobox");
	fireEvent.keyDown(first, { key: "Enter" });
	fireEvent.click(screen.getByRole("option", { name: "Saskaņot ar ProDev" }));
	for (const badge of [first, second]) {
		expect(badge).toBeDisabled();
		expect(badge.closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");
		expect(badge).toHaveTextContent("Saskaņot ar ProDev");
	}
	expect(unrelated).toBeEnabled();
	fireEvent.keyDown(second, { key: "Enter" });
	expect(screen.queryByRole("option")).not.toBeInTheDocument();
	expect(saveProdevBisReview).toHaveBeenCalledTimes(1);
	resolve(
		splitRows.map(({ recordId }) => ({
			recordId,
			state: {
				...defaultProdevBisReview,
				version: 1,
				status: "coordinate_with_prodev",
			},
		})),
	);
	await waitFor(() => expect(second).toBeEnabled());
	expect(first).toHaveTextContent("Saskaņot ar ProDev");
	expect(second).toHaveTextContent("Saskaņot ar ProDev");
	expect(unrelated).toHaveTextContent("Nesūtīt");
});

it("refreshes the related rows on failure and clears their saving state", async () => {
	jest
		.mocked(saveProdevBisReview)
		.mockRejectedValueOnce(new Error("Save failed"));
	jest.mocked(getProdevBisReview).mockResolvedValueOnce(
		splitRows.map(({ recordId }) => ({
			recordId,
			state: { ...defaultProdevBisReview, version: 1, status: "send_to_bis" },
		})),
	);
	render(<Review rows={splitRows} />);
	const [first, second] = screen.getAllByRole("combobox");
	fireEvent.keyDown(first, { key: "Enter" });
	fireEvent.click(screen.getByRole("option", { name: "Saskaņot ar ProDev" }));
	await waitFor(() => expect(second).toBeEnabled());
	expect(first).toHaveTextContent("Sūtīt uz BIS");
	expect(second).toHaveTextContent("Sūtīt uz BIS");
	expect(toast.error).toHaveBeenCalledTimes(1);
});
