import Form from "next/form";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	formatAmount,
	formatDuration,
} from "@/flows/sbstomme-construction/diary-format";
import { workerText } from "@/flows/sbstomme-construction/whatsapp-language";
import { formatDiaryRecordId } from "@/lib/site-diary/record-id";

const reportDate = new Intl.DateTimeFormat("lv-LV", {
	timeZone: "Europe/Riga",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

type WorkerProjectRecord = {
	diaryNumber: number;
	Date: Date | null;
	Works: string | null;
	Location: string | null;
	TimeInvolved: number | null;
	Amounts: number | null;
	Units: string | null;
	Comments: string | null;
	sbStommeApprovedAt: Date | null;
};

type WorkerProjectFilters = {
	search: string;
	from: string;
	to: string;
	status: "" | "pending" | "approved";
};

function displayDuration(value: number | null) {
	return formatDuration(value === null ? null : value * 60);
}

function ReportStatus({ approvedAt }: { approvedAt: Date | null }) {
	return (
		<Badge variant={approvedAt ? "secondary" : "outline"}>
			{workerText("lv", approvedAt ? "approved" : "awaitingApproval")}
		</Badge>
	);
}

export function SbStommeWorkerProjectView({
	project,
	records,
	filters,
	filterAction,
	latestPageHref,
	olderPageHref,
}: {
	project: { id: string; name: string };
	records: readonly WorkerProjectRecord[];
	filters: WorkerProjectFilters;
	filterAction: string;
	latestPageHref?: string;
	olderPageHref?: string;
}) {
	const fieldId = `worker-report-${project.id}`;
	const hasFilters = Boolean(
		filters.search || filters.from || filters.to || filters.status,
	);

	return (
		<section
			className="space-y-5"
			data-performance-ready="worker-project-records"
		>
			<div>
				<h1 className="text-2xl font-semibold">{project.name}</h1>
				<h2 className="mt-1 text-sm font-medium text-muted-foreground">
					Mani ieraksti
				</h2>
			</div>

			<Form
				key={JSON.stringify(filters)}
				action={filterAction}
				className="grid items-end gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-[minmax(12rem,2fr)_1fr_1fr_1fr_auto]"
			>
				<label
					htmlFor={`${fieldId}-search`}
					className="space-y-1.5 text-sm font-medium"
				>
					<span>Meklēt</span>
					<Input
						id={`${fieldId}-search`}
						name="search"
						type="search"
						maxLength={100}
						defaultValue={filters.search}
						placeholder="Darbs, vieta vai Nr."
					/>
				</label>
				<label
					htmlFor={`${fieldId}-from`}
					className="space-y-1.5 text-sm font-medium"
				>
					<span>No datuma</span>
					<Input
						id={`${fieldId}-from`}
						name="from"
						type="date"
						defaultValue={filters.from}
					/>
				</label>
				<label
					htmlFor={`${fieldId}-to`}
					className="space-y-1.5 text-sm font-medium"
				>
					<span>Līdz datumam</span>
					<Input
						id={`${fieldId}-to`}
						name="to"
						type="date"
						defaultValue={filters.to}
					/>
				</label>
				<label className="space-y-1.5 text-sm font-medium">
					<span>Statuss</span>
					<select
						name="status"
						defaultValue={filters.status}
						className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs"
					>
						<option value="">Visi statusi</option>
						<option value="pending">Gaida apstiprinājumu</option>
						<option value="approved">Apstiprināts</option>
					</select>
				</label>
				<div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-1">
					<Button type="submit">Atlasīt</Button>
					{hasFilters && (
						<Button asChild variant="ghost">
							<Link href={filterAction}>Notīrīt</Link>
						</Button>
					)}
				</div>
			</Form>

			{records.length ? (
				<>
					<div className="space-y-3 md:hidden">
						{records.map((record) => (
							<article
								key={record.diaryNumber}
								className="space-y-2 rounded-lg border p-4"
							>
								<div className="flex flex-wrap items-center justify-between gap-2">
									<p className="text-sm text-muted-foreground">
										{record.Date
											? reportDate.format(record.Date)
											: workerText("lv", "noDate")}{" "}
										· {formatDiaryRecordId(record.diaryNumber)}
									</p>
									<ReportStatus approvedAt={record.sbStommeApprovedAt} />
								</div>
								<h3 className="text-sm font-semibold">
									{record.Works || "Darbs"}
								</h3>
								<dl className="grid grid-cols-2 gap-2 text-sm">
									{record.Location && (
										<div className="col-span-2">
											<dt className="text-muted-foreground">Vieta</dt>
											<dd>{record.Location}</dd>
										</div>
									)}
									<div>
										<dt className="text-muted-foreground">Laiks</dt>
										<dd>{displayDuration(record.TimeInvolved)}</dd>
									</div>
									<div>
										<dt className="text-muted-foreground">Apjoms</dt>
										<dd>{formatAmount(record.Amounts, record.Units)}</dd>
									</div>
								</dl>
								{record.Comments && (
									<p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
										{record.Comments}
									</p>
								)}
							</article>
						))}
					</div>
					<div className="hidden rounded-lg border md:block">
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Nr.</TableHead>
									<TableHead>Datums</TableHead>
									<TableHead>Darbs</TableHead>
									<TableHead>Vieta</TableHead>
									<TableHead>Laiks</TableHead>
									<TableHead>Apjoms</TableHead>
									<TableHead>Komentārs</TableHead>
									<TableHead>Statuss</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{records.map((record) => (
									<TableRow key={record.diaryNumber}>
										<TableCell>
											{formatDiaryRecordId(record.diaryNumber)}
										</TableCell>
										<TableCell>
											{record.Date
												? reportDate.format(record.Date)
												: workerText("lv", "noDate")}
										</TableCell>
										<TableCell className="min-w-36 whitespace-normal font-medium">
											{record.Works || "—"}
										</TableCell>
										<TableCell className="whitespace-normal">
											{record.Location || "—"}
										</TableCell>
										<TableCell>
											{displayDuration(record.TimeInvolved)}
										</TableCell>
										<TableCell>
											{formatAmount(record.Amounts, record.Units)}
										</TableCell>
										<TableCell className="max-w-xs min-w-32 whitespace-pre-wrap break-words">
											{record.Comments || "—"}
										</TableCell>
										<TableCell>
											<ReportStatus approvedAt={record.sbStommeApprovedAt} />
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</div>
				</>
			) : (
				<p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
					{hasFilters
						? "Atlasei nav atbilstošu ierakstu."
						: "Šajā projektā tev vēl nav iesniegtu darbu."}
				</p>
			)}

			{(latestPageHref || olderPageHref) && (
				<nav className="flex flex-wrap gap-2" aria-label="Ierakstu lapas">
					{latestPageHref && (
						<Button asChild variant="outline">
							<Link href={latestPageHref}>Jaunākie ieraksti</Link>
						</Button>
					)}
					{olderPageHref && (
						<Button asChild variant="outline">
							<Link href={olderPageHref}>Vecāki ieraksti</Link>
						</Button>
					)}
				</nav>
			)}
		</section>
	);
}
