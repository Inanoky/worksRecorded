import { Camera, ChevronDown, ClipboardList } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	deviationNumber,
	deviationTimeZone,
} from "@/flows/sbstomme-construction/deviation-copy";
import {
	readSbStommeDeviationSummary,
	requireSbStommeDeviationWorkspace,
} from "@/flows/sbstomme-construction/deviation-register";
import { SbStommeDeviationRefresh } from "@/flows/sbstomme-construction/SbStommeDeviationRefresh";
import { prisma } from "@/lib/utils/db";
import {
	resolveSbStommeDeviation,
	updateSbStommeDeviationSettings,
} from "@/server/actions/sbstomme-deviations";

const filters = [
	{ id: "all", label: "Visas" },
	{ id: "open", label: "Atvērtas" },
	{ id: "resolved", label: "Atrisinātas" },
] as const;
const pageSize = 25;

export default async function SbStommeDeviationsPage({
	params,
	searchParams,
}: {
	params: Promise<{ siteId: string }>;
	searchParams: Promise<{ status?: string; page?: string }>;
}) {
	const [{ siteId }, query] = await Promise.all([params, searchParams]);
	const workspace = await requireSbStommeDeviationWorkspace(siteId);
	const status = filters.find(({ id }) => id === query.status)?.id ?? "all";
	const requestedPage =
		typeof query.page === "string" && /^\d{1,5}$/.test(query.page)
			? Math.max(1, Number(query.page))
			: 1;
	const scope = { siteId, organizationId: workspace.organizationId };
	const where = {
		...scope,
		...(status === "open"
			? { resolvedAt: null }
			: status === "resolved"
				? { resolvedAt: { not: null } }
				: {}),
	};
	const [summary, filteredCount, site] = await Promise.all([
		readSbStommeDeviationSummary(scope),
		status === "all" ? null : prisma.sbStommeDeviation.count({ where }),
		prisma.site.findUnique({
			where: { id: siteId },
			select: {
				sbStommeDeviationAddress: true,
				sbStommeDeviationCurrency: true,
			},
		}),
	]);
	const count = filteredCount ?? summary.count;
	const lastPage = Math.max(1, Math.ceil(count / pageSize));
	const page = Math.min(requestedPage, lastPage);
	const reports = await prisma.sbStommeDeviation.findMany({
		where,
		orderBy: [{ createdAt: "desc" }, { number: "desc" }],
		skip: (page - 1) * pageSize,
		take: pageSize,
	});
	const href = `/dashboard/sites/${siteId}/deviations`;
	const formatDate = (date: Date) =>
		new Intl.DateTimeFormat("lv-LV", {
			dateStyle: "medium",
			timeZone: deviationTimeZone,
		}).format(date);

	return (
		<main className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
			<SbStommeDeviationRefresh siteId={siteId} revision={summary.revision} />
			<header className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<p className="text-sm text-muted-foreground">{workspace.name}</p>
					<h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
						Novirzes
					</h1>
				</div>
				{workspace.sbStommeRole === "project_manager" && (
					<details className="w-full rounded-lg border bg-card px-3 py-2 sm:w-auto">
						<summary className="cursor-pointer text-sm font-medium">
							Ziņojuma iestatījumi
						</summary>
						<form
							action={updateSbStommeDeviationSettings.bind(null, siteId)}
							className="mt-3 grid gap-3 sm:min-w-72"
						>
							<label
								htmlFor={`deviation-address-${siteId}`}
								className="grid gap-1 text-sm"
							>
								Projekta adrese
								<Input
									id={`deviation-address-${siteId}`}
									name="address"
									maxLength={250}
									defaultValue={site?.sbStommeDeviationAddress ?? ""}
								/>
							</label>
							<label className="grid gap-1 text-sm">
								Izmaksu valūta
								<select
									className="h-9 rounded-md border bg-background px-2 text-sm"
									name="currency"
									defaultValue={site?.sbStommeDeviationCurrency ?? "SEK"}
								>
									<option value="SEK">SEK</option>
									<option value="EUR">EUR</option>
								</select>
							</label>
							<Button type="submit" size="sm">
								Saglabāt iestatījumus
							</Button>
						</form>
					</details>
				)}
			</header>
			<nav
				aria-label="Noviržu statuss"
				className="flex flex-wrap items-center gap-2"
			>
				{filters.map(({ id, label }) => (
					<Button
						key={id}
						size="sm"
						variant={id === status ? "default" : "outline"}
						asChild
					>
						<Link
							href={id === "all" ? href : `${href}?status=${id}`}
							aria-current={id === status ? "page" : undefined}
						>
							{label}
						</Link>
					</Button>
				))}
				<span className="ml-auto text-sm tabular-nums text-muted-foreground">
					Kopā {count}
				</span>
			</nav>
			{reports.length ? (
				<div className="divide-y overflow-hidden rounded-xl border bg-card">
					{reports.map((report) => (
						<details key={report.id} className="group">
							<summary className="grid cursor-pointer list-none grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-muted/50 sm:grid-cols-[5.5rem_7.5rem_1fr_6.5rem_auto] [&::-webkit-details-marker]:hidden">
								<span className="font-mono text-sm font-semibold tabular-nums">
									{deviationNumber(report.number)}
								</span>
								<time
									dateTime={report.createdAt.toISOString()}
									className="text-sm text-muted-foreground"
								>
									{formatDate(report.createdAt)}
								</time>
								<span className="col-span-2 row-start-2 min-w-0 truncate text-sm font-medium sm:col-auto sm:row-auto">
									{report.description}
								</span>
								<Badge
									variant="outline"
									className={
										report.resolvedAt
											? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
											: "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-300"
									}
								>
									{report.resolvedAt ? "Atrisināts" : "Atvērts"}
								</Badge>
								<ChevronDown
									aria-hidden="true"
									className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
								/>
							</summary>
							<div className="space-y-4 border-t bg-muted/20 p-4">
								<dl className="grid gap-3 text-sm sm:grid-cols-2">
									<div>
										<dt className="text-muted-foreground">Sastādītājs</dt>
										<dd className="font-medium">{report.reportedBy}</dd>
									</div>
									<div>
										<dt className="text-muted-foreground">Projekta adrese</dt>
										<dd className="font-medium">
											{report.projectAddress ?? "Nav norādīta"}
										</dd>
									</div>
									<div>
										<dt className="text-muted-foreground">
											Aptuvenās izmaksas
										</dt>
										<dd className="font-medium">
											{report.estimatedCost === null
												? "Tiks precizētas"
												: new Intl.NumberFormat("lv-LV", {
														style: "currency",
														currency: report.currency,
													}).format(report.estimatedCost.toNumber())}
										</dd>
									</div>
									{report.resolvedAt && (
										<div>
											<dt className="text-muted-foreground">
												Atrisināšanas datums
											</dt>
											<dd className="font-medium">
												{formatDate(report.resolvedAt)}
											</dd>
										</div>
									)}
								</dl>
								<section>
									<h2 className="text-sm font-semibold">Problēmas apraksts</h2>
									<p className="mt-1 whitespace-pre-wrap break-words text-sm">
										{report.description}
									</p>
								</section>
								<section>
									<h2 className="text-sm font-semibold">
										Iespējamais risinājums
									</h2>
									<p className="mt-1 whitespace-pre-wrap break-words text-sm">
										{report.proposedFix}
									</p>
								</section>
								{report.photos.length > 0 && (
									<ul
										aria-label="Pievienotie foto"
										className="flex flex-wrap gap-2"
									>
										{report.photos.map((url, index) => (
											<li key={url}>
												<Button variant="outline" size="sm" asChild>
													<a href={url} target="_blank" rel="noreferrer">
														<Camera aria-hidden="true" />
														Foto {index + 1}
													</a>
												</Button>
											</li>
										))}
									</ul>
								)}
								{!report.resolvedAt && workspace.sbStommeRole && (
									<form
										action={resolveSbStommeDeviation.bind(
											null,
											siteId,
											report.id,
										)}
									>
										<Button type="submit" size="sm">
											Atzīmēt kā atrisinātu
										</Button>
									</form>
								)}
							</div>
						</details>
					))}
				</div>
			) : (
				<div className="rounded-xl border border-dashed px-4 py-12 text-center">
					<ClipboardList
						aria-hidden="true"
						className="mx-auto mb-2 size-6 text-muted-foreground"
					/>
					<p className="text-sm font-medium">
						{status === "all"
							? "Projektam vēl nav novirzes ziņojumu"
							: "Nav ziņojumu ar šo statusu"}
					</p>
					{status === "all" && (
						<p className="mt-1 text-sm text-muted-foreground">
							Darbinieks var iesniegt ziņojumu WhatsApp izvēlnē.
						</p>
					)}
				</div>
			)}
			{lastPage > 1 && (
				<nav
					aria-label="Noviržu lapas"
					className="flex items-center justify-between gap-2 text-sm"
				>
					{page > 1 ? (
						<Button variant="outline" size="sm" asChild>
							<Link href={`${href}?status=${status}&page=${page - 1}`}>
								Iepriekšējā
							</Link>
						</Button>
					) : (
						<span />
					)}
					<span>
						{page} no {lastPage}
					</span>
					{page < lastPage ? (
						<Button variant="outline" size="sm" asChild>
							<Link href={`${href}?status=${status}&page=${page + 1}`}>
								Nākamā
							</Link>
						</Button>
					) : (
						<span />
					)}
				</nav>
			)}
		</main>
	);
}
