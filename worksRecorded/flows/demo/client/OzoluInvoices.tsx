"use client";

import {
	ArrowLeft,
	ChevronRight,
	FileText,
	GitBranch,
	ReceiptText,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { TgemApprovalControls } from "@/flows/tgem-invoice-approval/frontend/TgemApprovalControls";
import { TgemApprovalSetup } from "@/flows/tgem-invoice-approval/frontend/TgemApprovalSetup";
import { cn } from "@/lib/utils/utils";
import { DEMO_SITE_ID } from "../constants";
import { type ApprovalState, review, statusLabels } from "./approvals";
import { displayDate, type Invoice, invoices } from "./deliveries";
import { navigate, useInvoiceId } from "./navigation";
import { money } from "./offer";
import type { LocalData } from "./store";

function Status({ status }: { status: keyof typeof statusLabels }) {
	return (
		<span
			className={cn(
				"inline-flex rounded-full px-2.5 py-1 text-xs font-medium",
				{
					approved: "bg-emerald-100 text-emerald-800",
					in_approval: "bg-blue-100 text-blue-800",
					needs_review: "bg-muted text-muted-foreground",
					changes_requested: "bg-amber-100 text-amber-800",
					rejected: "bg-red-100 text-red-800",
				}[status],
			)}
		>
			{statusLabels[status]}
		</span>
	);
}

function InvoiceReview({
	invoice,
	approvals,
}: {
	invoice: Invoice;
	approvals: ApprovalState;
}) {
	const record = review(approvals, invoice.id);
	const current = record.approvalSteps.find(
		(step) => step.status === "current",
	);
	return (
		<div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(28rem,42%)]">
			<Card className="min-w-0 gap-0 overflow-hidden py-0 shadow-none">
				<div className="flex flex-wrap items-start justify-between gap-3 border-b p-5">
					<div>
						<h2 className="text-lg font-semibold">{invoice.supplier}</h2>
						<p className="mt-1 text-sm text-muted-foreground">
							{invoice.number} · {displayDate(invoice.date)}
						</p>
					</div>
					<Status status={record.status} />
				</div>
				<Table aria-label="Rēķina pozīcijas">
					<TableHeader className="bg-muted/40">
						<TableRow>
							<TableHead className="pl-4">Pozīcija</TableHead>
							<TableHead>Tāme</TableHead>
							<TableHead className="text-right">Daudzums</TableHead>
							<TableHead className="pr-4 text-right">Summa</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{invoice.lines.map((line) => (
							<TableRow key={line.id}>
								<TableCell className="min-w-36 whitespace-normal py-3 pl-4">
									{line.label}
								</TableCell>
								<TableCell>{line.position || "—"}</TableCell>
								<TableCell className="text-right tabular-nums">
									{line.quantity?.toLocaleString("lv-LV") ?? "—"} {line.unit}
								</TableCell>
								<TableCell className="pr-4 text-right tabular-nums">
									{line.cents != null ? money(line.cents) : "—"}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
				<div className="flex items-center justify-between border-t bg-muted/30 p-4 font-semibold">
					<span>Kopā</span>
					{money(invoice.cents)}
				</div>
				<div className="flex flex-wrap gap-2 p-4">
					{invoice.url?.startsWith("/demo/") && (
						<Button asChild size="sm" variant="outline">
							<a href={invoice.url} target="_blank" rel="noreferrer">
								<FileText />
								Atvērt PDF
							</a>
						</Button>
					)}
					<Button
						size="sm"
						variant="outline"
						onClick={() => navigate("warehouse")}
					>
						Grāmatvedība
					</Button>
				</div>
			</Card>
			<div className="min-w-0 space-y-3">
				<p className="text-sm text-muted-foreground" aria-live="polite">
					{current
						? `Lēmumu pieņemat kā ${current.approverName}.`
						: record.status === "approved"
							? "Rēķins ir apstiprināts visos posmos."
							: "Lēmumi saglabājas šajā pārlūkā."}
				</p>
				<TgemApprovalControls
					key={invoice.id}
					organizationLanguage="lv"
					invoice={{
						...record,
						id: invoice.id,
						permissions: ["invoice.submit_approval", "invoice.approve"],
					}}
					currentUserId={current?.approverUserId ?? "ozolu-user"}
					approvalSetup={approvals.setup}
					onChanged={async () => {}}
				/>
			</div>
		</div>
	);
}

export function OzoluInvoices({ data }: { data: LocalData }) {
	const [setup, setSetup] = useState(false);
	const [search, setSearch] = useState("");
	const selectedId = useInvoiceId();
	const list = invoices(data.snapshot.forma2.data.clientCosts);
	const selected = list.find((entry) => entry.id === selectedId);
	const visible = list.filter((entry) =>
		[
			entry.number,
			entry.supplier,
			statusLabels[review(data.approvals, entry.id).status],
		]
			.join(" ")
			.toLocaleLowerCase("lv")
			.includes(search.trim().toLocaleLowerCase("lv")),
	);
	return (
		<div className="mx-auto max-w-7xl space-y-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h1 className="text-2xl font-semibold tracking-tight">Rēķini</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						{selected
							? "Rēķina pārbaude"
							: setup
								? "Jaunā secība attiecas uz nākamajām apstiprināšanas kārtām."
								: "Piegādātāju rēķini un apstiprinājumi"}
					</p>
				</div>
				{selected || setup ? (
					<Button
						variant="outline"
						onClick={() => {
							setSetup(false);
							if (selected) navigate("invoices");
						}}
					>
						<ArrowLeft />
						Visi rēķini
					</Button>
				) : (
					<Button variant="outline" onClick={() => setSetup(true)}>
						<GitBranch />
						Apstiprināšanas plūsma
					</Button>
				)}
			</div>
			{selected ? (
				<InvoiceReview invoice={selected} approvals={data.approvals} />
			) : setup ? (
				<TgemApprovalSetup
					siteId={DEMO_SITE_ID}
					organizationLanguage="lv"
					setup={data.approvals.setup}
					onSaved={async () => {}}
				/>
			) : (
				<Card className="gap-0 overflow-hidden py-0 shadow-none">
					<div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
						<h2 className="flex items-center gap-2 font-semibold">
							<ReceiptText className="size-5 text-emerald-700" />
							Rēķini ({visible.length})
						</h2>
						<Input
							className="sm:max-w-72"
							type="search"
							aria-label="Meklēt rēķinus"
							placeholder="Rēķina numurs, piegādātājs, statuss…"
							value={search}
							onChange={(e) => setSearch(e.target.value)}
						/>
					</div>
					<Table aria-label="Piegādātāju rēķini">
						<TableHeader className="bg-muted/40">
							<TableRow>
								{[
									"Rēķina Nr.",
									"Piegādātājs",
									"Datums",
									"Summa",
									"Statuss",
									"Apstiprinātājs",
									"",
								].map((label) => (
									<TableHead
										key={label}
										className={cn(
											"first:pl-4",
											label === "Summa" && "text-right",
										)}
									>
										{label}
									</TableHead>
								))}
							</TableRow>
						</TableHeader>
						<TableBody>
							{visible.map((entry) => {
								const record = review(data.approvals, entry.id);
								const current = record.approvalSteps.find(
									(step) => step.status === "current",
								);
								return (
									<TableRow
										className="cursor-pointer"
										key={entry.id}
										onClick={() => navigate("invoices", entry.id)}
									>
										<TableCell className="pl-4">
											<button
												type="button"
												className="py-2 font-medium text-emerald-700 hover:underline dark:text-emerald-400"
											>
												{entry.number}
											</button>
										</TableCell>
										<TableCell>{entry.supplier}</TableCell>
										<TableCell>{displayDate(entry.date)}</TableCell>
										<TableCell className="text-right font-medium tabular-nums">
											{money(entry.cents)}
										</TableCell>
										<TableCell>
											<Status status={record.status} />
										</TableCell>
										<TableCell>{current?.approverName ?? "—"}</TableCell>
										<TableCell>
											<ChevronRight className="size-4 text-muted-foreground" />
										</TableCell>
									</TableRow>
								);
							})}
							{!visible.length && (
								<TableRow>
									<TableCell
										className="h-28 text-center text-muted-foreground"
										colSpan={7}
									>
										Rēķini nav atrasti.
									</TableCell>
								</TableRow>
							)}
						</TableBody>
					</Table>
				</Card>
			)}
		</div>
	);
}
