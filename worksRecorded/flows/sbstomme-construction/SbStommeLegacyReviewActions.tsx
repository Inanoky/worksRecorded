"use client";

import { Check, Ellipsis, History, Loader2, Pencil } from "lucide-react";
import { lazy, type ReactNode, Suspense, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { approveSbStommeDiaryEntry } from "@/server/actions/sbstomme-diary";
import type { SbStommeLegacyReview } from "./diary-record";

const DiaryEditor = lazy(async () => ({
	default: (await import("./SbStommeDiaryEditor")).SbStommeDiaryEditor,
}));
const DiaryHistory = lazy(async () => ({
	default: (await import("./SbStommeDiaryHistory")).SbStommeDiaryHistory,
}));

const labels = {
	lv: {
		pending: "Gaida apstiprinājumu",
		approved: "Apstiprināts",
		approve: "Apstiprināt",
		edit: "Labot",
		history: "Labojumu vēsture",
		actions: "Ieraksta darbības",
		loadEditor: "Ielādē ierakstu…",
		loadHistory: "Ielādē labojumu vēsturi…",
		failed:
			"Ierakstu neizdevās apstiprināt. Atjaunojiet ierakstus un mēģiniet vēlreiz.",
	},
	en: {
		pending: "Pending approval",
		approved: "Approved",
		approve: "Approve",
		edit: "Edit",
		history: "Edit history",
		actions: "Record actions",
		loadEditor: "Loading record…",
		loadHistory: "Loading edit history…",
		failed: "Could not approve the record. Refresh the records and try again.",
	},
};

export function SbStommeLegacyReviewActions({
	siteId,
	entryId,
	review,
	language,
	compact = false,
	menuItems,
	onApproved,
	onSaved,
}: {
	siteId: string;
	entryId: string;
	review?: SbStommeLegacyReview;
	language: "lv" | "en";
	compact?: boolean;
	menuItems?: ReactNode;
	onApproved: (previousRevision: string, revision: string) => void;
	onSaved: () => void;
}) {
	const [approving, setApproving] = useState(false);
	const [dialog, setDialog] = useState<"edit" | "history" | null>(null);
	const dialogRequested = useRef<"edit" | "history" | null>(null);
	const t = labels[language];
	const pending = review?.status === "pending";

	async function approve() {
		const revision = review?.revision;
		if (!revision || approving) return;
		setApproving(true);
		try {
			const result = await approveSbStommeDiaryEntry(siteId, entryId, revision);
			if (result.ok) onApproved(revision, result.revision);
			else toast.error(result.message);
		} catch {
			toast.error(t.failed);
		} finally {
			setApproving(false);
		}
	}

	return (
		<div
			className={
				compact
					? "flex flex-1 items-center justify-end gap-2"
					: "flex flex-col items-center gap-1"
			}
		>
			{review && (
				<span
					aria-live="polite"
					className={
						(compact ? "mr-auto whitespace-nowrap " : "") +
						(pending
							? "inline-block rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200"
							: "inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200")
					}
				>
					{t[review.status]}
				</span>
			)}
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						type="button"
						size="icon"
						variant="ghost"
						className="size-8"
						aria-label={t.actions}
						disabled={approving}
					>
						{approving ? (
							<Loader2
								className="size-4 motion-safe:animate-spin"
								aria-hidden="true"
							/>
						) : (
							<Ellipsis className="size-4" aria-hidden="true" />
						)}
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					onCloseAutoFocus={() => {
						if (!dialogRequested.current) return;
						setDialog(dialogRequested.current);
						dialogRequested.current = null;
					}}
				>
					{review?.revision && pending ? (
						<DropdownMenuItem
							disabled={approving}
							onSelect={() => void approve()}
						>
							<Check aria-hidden="true" />
							{t.approve}
						</DropdownMenuItem>
					) : null}
					{review?.revision ? (
						<DropdownMenuItem
							disabled={approving}
							onSelect={() => {
								dialogRequested.current = "edit";
							}}
						>
							<Pencil aria-hidden="true" />
							{t.edit}
						</DropdownMenuItem>
					) : null}
					<DropdownMenuItem
						onSelect={() => {
							dialogRequested.current = "history";
						}}
					>
						<History aria-hidden="true" />
						{t.history}
					</DropdownMenuItem>
					{menuItems ? <DropdownMenuSeparator /> : null}
					{menuItems}
				</DropdownMenuContent>
			</DropdownMenu>
			{dialog === "edit" ? (
				<Suspense
					fallback={
						<span aria-live="polite" className="text-xs">
							{t.loadEditor}
						</span>
					}
				>
					<DiaryEditor
						siteId={siteId}
						entryId={entryId}
						onClose={() => setDialog(null)}
						onSaved={() => {
							setDialog(null);
							onSaved();
						}}
					/>
				</Suspense>
			) : null}
			{dialog === "history" ? (
				<Suspense
					fallback={
						<span aria-live="polite" className="text-xs">
							{t.loadHistory}
						</span>
					}
				>
					<DiaryHistory
						siteId={siteId}
						entryId={entryId}
						language={language}
						onClose={() => setDialog(null)}
					/>
				</Suspense>
			) : null}
		</div>
	);
}
