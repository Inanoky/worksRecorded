"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import type {
	ProdevBisReview,
	ProdevBisReviewStatus,
	ProdevBisReviewUpdate,
} from "@/lib/site-diary/prodev-bis-review";
import {
	getProdevBisReview,
	saveProdevBisReview,
} from "@/server/actions/prodev-bis-review";

type ReviewTarget = {
	siteId: string;
	recordId: string;
	groupId?: string;
	state?: ProdevBisReview;
};

function reviewKey({ siteId, groupId, recordId }: ReviewTarget) {
	return `${siteId}:${groupId ?? recordId}`;
}

export function useProdevBisReview(
	onChange: (updates: ProdevBisReviewUpdate[]) => void,
) {
	const inFlight = useRef(new Map<string, ProdevBisReviewStatus>());
	const [pending, setPending] = useState<
		ReadonlyMap<string, ProdevBisReviewStatus>
	>(() => new Map());

	async function selectStatus(
		target: ReviewTarget,
		status: ProdevBisReviewStatus,
	) {
		const { siteId, recordId, state } = target;
		const key = reviewKey(target);
		if (
			inFlight.current.has(key) ||
			status === (state?.status ?? "do_not_send")
		)
			return;

		inFlight.current.set(key, status);
		setPending(new Map(inFlight.current));
		try {
			const updates = await saveProdevBisReview({
				siteId,
				recordId,
				requestId: crypto.randomUUID(),
				status,
				expectedVersion: state?.version ?? 0,
			}).catch(() => getProdevBisReview({ siteId, recordId }));
			onChange(updates);
			if (
				updates.find((update) => update.recordId === recordId)?.state.status !==
				status
			) {
				toast.error("Neizdevās saglabāt BIS atzīmi. Mēģiniet vēlreiz.");
			}
		} catch {
			toast.error("Neizdevās saglabāt BIS atzīmi. Mēģiniet vēlreiz.");
		} finally {
			inFlight.current.delete(key);
			setPending(new Map(inFlight.current));
		}
	}

	return {
		selectStatus,
		pendingFor: (target: ReviewTarget) => pending.get(reviewKey(target)),
	};
}
