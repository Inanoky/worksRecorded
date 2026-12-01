import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { defaultProdevBisReview } from "@/lib/site-diary/prodev-bis-review";
import { saveProdevBisReview } from "@/server/actions/prodev-bis-review";
import { ProdevBisReviewBadge } from "./ProdevBisReviewBadge";

jest.mock("@/server/actions/prodev-bis-review", () => ({
	getProdevBisReview: jest.fn(),
	saveProdevBisReview: jest.fn(),
}));
jest.mock("@/server/actions/fima-diary-collaboration", () => ({
	getFimaDiaryCollaboration: jest.fn(),
}));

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
		function Review() {
			const [state, setState] = useState(defaultProdevBisReview);
			return (
				<ProdevBisReviewBadge
					siteId="site"
					recordId="record"
					state={state}
					onChange={([next]) => setState(next.state)}
				/>
			);
		}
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
