type DescriptionRow = {
	[key: string]: unknown;
};

export function getProdevBisWorkDescription(works: unknown) {
	return String(works ?? "")
		.trim()
		.replace(/^(?:Darbi|Works)\s*:\s*/i, "")
		.replace(/^\d+(?:\.\d+)+\.?[ \t]+[^\r\n]+?[ \t]+[-–—][ \t]+/, "")
		.trim();
}

export function getBisWorkDescription(
	row: DescriptionRow,
	config: {
		otherSettings?: {
			bisWorkDescriptionField?: unknown;
			prodevBisReview?: boolean;
		};
	},
) {
	if (config.otherSettings?.prodevBisReview) {
		return getProdevBisWorkDescription(row.Works);
	}

	const configured = config.otherSettings?.bisWorkDescriptionField;
	const field =
		typeof configured === "string" &&
		[
			"Works",
			"Works_Custom_1",
			"Works_Custom_2",
			"Comments",
			"Comments_Custom_1",
			"Comments_Custom_2",
		].includes(configured)
			? configured
			: "Comments";
	return String(row[field] ?? "");
}
