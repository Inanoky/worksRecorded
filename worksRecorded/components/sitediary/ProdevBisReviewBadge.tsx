"use client";

import { LoaderCircle } from "lucide-react";
import {
	defaultProdevBisReview,
	type ProdevBisReview,
	type ProdevBisReviewStatus,
	prodevBisReviewLabels,
} from "@/lib/site-diary/prodev-bis-review";
import { DiaryBadgeHistory } from "./FimaBadgeHistory";
import { DiaryStatusSelect } from "./FimaStatusSelect";

const tones = {
	do_not_send: "border-red-200 bg-red-50 text-red-700",
	send_to_bis: "border-[#B8E0C6] bg-[#ECF8F0] text-[#159447]",
	coordinate_with_prodev: "border-amber-200 bg-amber-50 text-amber-700",
	ready_for_approval: "border-violet-200 bg-violet-50 text-violet-700",
};

export function ProdevBisReviewBadge({
	state = defaultProdevBisReview,
	pending,
	onSelect,
}: {
	state?: ProdevBisReview;
	pending?: ProdevBisReviewStatus;
	onSelect: (status: ProdevBisReviewStatus) => void;
}) {
	return (
		<DiaryStatusSelect
			status={pending ?? state.status}
			selectStatus={onSelect}
			choices={prodevBisReviewLabels}
			tones={tones}
			saving={pending !== undefined}
			disabled={pending !== undefined}
			label="Nosūtīšanas atzīme"
			actor={state.history.at(-1)}
			history={
				pending ? (
					<LoaderCircle
						aria-hidden="true"
						className="mt-0.5 size-3 shrink-0 text-muted-foreground motion-safe:animate-spin"
					/>
				) : (
					<DiaryBadgeHistory
						history={state.history.map((event) => ({
							...event,
							text: `${prodevBisReviewLabels[event.from]} → ${prodevBisReviewLabels[event.to]}`,
						}))}
					/>
				)
			}
		/>
	);
}
