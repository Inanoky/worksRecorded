"use client";

import { Mic } from "lucide-react";
import { FimaReviewPanel } from "./FimaReviewPanel";
import {
	OriginalSourceContent,
	type OriginalSourceContentProps,
} from "./OriginalSourceContent";

type DiarySource = OriginalSourceContentProps & {
	createdBy?: string | null;
	Works?: string | null;
	Location?: string | null;
};

function reporter(row: DiarySource) {
	return row.createdBy?.trim() || "Ziņotājs nav norādīts";
}

export function DiarySourceTrigger({
	row,
	onOpen,
}: {
	row: DiarySource;
	onOpen: (button: HTMLButtonElement) => void;
}) {
	if (
		!row.createdBy &&
		!row.originalAudioUrl &&
		!row.originalUserComment &&
		!row.sectionMapping
	)
		return <span className="text-muted-foreground">—</span>;
	return (
		<button
			type="button"
			aria-label={`Atvērt avotu · ${reporter(row)}`}
			className="inline-flex items-center gap-1.5 rounded text-left font-medium text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
			onClick={(event) => onOpen(event.currentTarget)}
		>
			{row.originalAudioUrl ? (
				<Mic aria-hidden className="size-3 shrink-0" />
			) : null}
			<span className="break-words">{reporter(row)}</span>
		</button>
	);
}

export function DiarySourceSidebar({
	row,
	onClose,
	onRestoreFocus,
}: {
	row: DiarySource | null;
	onClose: () => void;
	onRestoreFocus: () => void;
}) {
	return (
		<FimaReviewPanel
			open={Boolean(row)}
			title="Ieraksta avots"
			description={
				row
					? [row.Works, row.Location].filter(Boolean).join(" · ") ||
						"Būvdarbu žurnāls"
					: "Būvdarbu žurnāls"
			}
			onClose={onClose}
			onRestoreFocus={onRestoreFocus}
		>
			{row ? (
				<div className="space-y-4">
					<div>
						<p className="text-xs text-muted-foreground">Ziņoja</p>
						<p className="font-medium">{reporter(row)}</p>
					</div>
					<OriginalSourceContent
						sectionMapping={row.sectionMapping}
						originalUserComment={row.originalUserComment}
						originalAudioUrl={row.originalAudioUrl}
						audioLabel="Parauga balss ziņa"
					/>
				</div>
			) : null}
		</FimaReviewPanel>
	);
}
