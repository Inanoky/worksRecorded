import { getBisWorkDescription } from "./work-description";

describe("configured BIS work description", () => {
	it("uses ProDev Darbi and removes only the estimate heading", () => {
		const config = { otherSettings: { prodevBisReview: true } };
		expect(
			getBisWorkDescription(
				{
					Works:
						"2.5 Pagrabstāva pārsegumi - Pagraba griestu izlīdzināšana 2-10mm (20%)",
					Comments: "Sakret BAK un dienas apjoma aplēse",
				},
				config,
			),
		).toBe("Pagraba griestu izlīdzināšana 2-10mm (20%)");
		expect(getBisWorkDescription({ Works: "2.5 m caurules" }, config)).toBe(
			"2.5 m caurules",
		);
	});

	it("uses the BIS work column without adding KUCE source notes", () => {
		expect(
			getBisWorkDescription(
				{
					Works: "Montaż podwieszeń",
					Works_Custom_1: "Konsoles montāža balstā 8-155",
					Comments: "KUCE source path and crew notes",
				},
				{ otherSettings: { bisWorkDescriptionField: "Works_Custom_1" } },
			),
		).toBe("Konsoles montāža balstā 8-155");
	});
	it("leaves an unprepared BIS description empty instead of using source notes", () => {
		expect(
			getBisWorkDescription(
				{ Works_Custom_1: null, Comments: "KUCE source notes" },
				{ otherSettings: { bisWorkDescriptionField: "Works_Custom_1" } },
			),
		).toBe("");
	});
	it("preserves the existing source for projects without a configured BIS work field", () => {
		expect(
			getBisWorkDescription({ Comments: "Existing work description" }, {}),
		).toBe("Existing work description");
	});
});
