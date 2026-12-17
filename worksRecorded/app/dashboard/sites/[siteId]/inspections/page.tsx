import { Camera, ChevronDown, ClipboardCheck, Download } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
	inspectionNumber,
	inspectionProblemNames,
	inspectionProblemOptions,
	inspectionToday,
	inspectionWeek,
} from "@/flows/sbstomme-construction/inspection-fields";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";
import {
	reviewSbStommeInspection,
	setSbStommeInspectionWorkers,
} from "@/server/actions/sbstomme-inspections";

const filters = [
	{ key: "all", label: "Visas" },
	{ key: "pending", label: "Gaida apstiprinājumu" },
	{ key: "approved", label: "Apstiprinātas" },
] as const;
const notices = {
	approved: "Kontrole apstiprināta.",
	saved: "Izmaiņas saglabātas. Kontrole gaida apstiprinājumu.",
	invalid:
		"Pārbaudi piegādātāju, datumu un rezultātu. Bez defektiem izvēlies tikai vienu atbilstošo atbildi.",
	"photo-required": "Lai saglabātu defektu, vispirms pievieno foto.",
	"photo-limit": "Kontrolei var pievienot līdz sešiem foto.",
	"photo-invalid": "Pievieno JPG, PNG vai WebP attēlu līdz 3 MB.",
	"photo-saved": "Foto pievienots. Kontrole gaida apstiprinājumu.",
	conflict: "Ieraksts ir mainīts. Pārbaudi jaunākos datus un mēģini vēlreiz.",
} as const;
const dateString = (date: Date) => date.toISOString().slice(0, 10);
const dateLabel = (date: Date) =>
	new Intl.DateTimeFormat("lv-LV", {
		dateStyle: "medium",
		timeZone: "UTC",
	}).format(date);
const pageSize = 25;

export default async function SbStommeInspectionsPage({
	params,
	searchParams,
}: {
	params: Promise<{ siteId: string }>;
	searchParams: Promise<{
		week?: string;
		status?: string;
		page?: string;
		notice?: string;
	}>;
}) {
	const [{ siteId }, query] = await Promise.all([params, searchParams]);
	const workspace = await getWorkspaceAccess(siteId);
	if (
		workspace.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION ||
		!workspace.organizationId
	)
		notFound();
	const manager = Boolean(workspace.sbStommeRole);
	const { start, end } = inspectionWeek(query.week);
	const week = dateString(start);
	const sunday = new Date(end.getTime() - 86400000);
	const status = filters.find(({ key }) => key === query.status)?.key ?? "all";
	const requestedPage =
		typeof query.page === "string" && /^\d{1,5}$/.test(query.page)
			? Math.max(1, Number(query.page))
			: 1;
	const scope = { siteId, organizationId: workspace.organizationId };
	const where = {
		...scope,
		inspectionDate: { gte: start, lt: end },
		...(status === "approved"
			? { approvedAt: { not: null } }
			: status === "pending"
				? { approvedAt: null }
				: {}),
	};
	const [count, workers] = await Promise.all([
		prisma.sbStommeInspection.count({ where }),
		manager
			? prisma.sbStommeProjectMember.findMany({
					where: {
						role: "worker",
						siteId,
						userId: null,
						worker: { organizationId: scope.organizationId },
						approvedAt: { not: null },
						approvedByUserId: { not: null },
					},
					select: {
						workerId: true,
						canSubmitInspection: true,
						worker: { select: { name: true, surname: true, phone: true } },
					},
					orderBy: [
						{ worker: { name: "asc" } },
						{ worker: { surname: "asc" } },
					],
				})
			: [],
	]);
	const lastPage = Math.max(1, Math.ceil(count / pageSize));
	const page = Math.min(requestedPage, lastPage);
	const reports = await prisma.sbStommeInspection.findMany({
		where,
		orderBy: [{ inspectionDate: "desc" }, { number: "desc" }],
		skip: (page - 1) * pageSize,
		take: pageSize,
	});
	const assigned = workers.filter((worker) => worker.canSubmitInspection);
	const href = `/dashboard/sites/${siteId}/inspections`;
	const filterHref = (filter: string, pageNumber: number) =>
		`${href}?week=${week}&status=${filter}&page=${pageNumber}`;
	const notice =
		typeof query.notice === "string" && Object.hasOwn(notices, query.notice)
			? notices[query.notice as keyof typeof notices]
			: undefined;

	return (
		<main className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
			<header className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<p className="text-sm text-muted-foreground">{workspace.name}</p>
					<h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
						Pieņemšanas kontrole
					</h1>
				</div>
				{manager && (
					<details className="w-full rounded-lg border bg-card px-3 py-2 sm:w-auto">
						<summary className="cursor-pointer text-sm font-medium">
							Norīkotie darbinieki ({assigned.length}/2)
						</summary>
						{workers.length ? (
							<form
								action={setSbStommeInspectionWorkers.bind(null, siteId)}
								className="mt-3 grid gap-3 sm:min-w-72"
							>
								{[0, 1].map((index) => (
									<label key={index} className="grid gap-1 text-sm">
										{index + 1}. darbinieks
										<select
											name="inspector"
											defaultValue={assigned[index]?.workerId ?? ""}
											className="h-9 rounded-md border bg-background px-2 text-sm"
										>
											<option value="">Nav norīkots</option>
											{workers.flatMap(({ workerId, worker }) =>
												workerId && worker?.phone
													? [
															<option key={workerId} value={workerId}>
																{[worker.name, worker.surname]
																	.filter(Boolean)
																	.join(" ") || "Darbinieks"}
															</option>,
														]
													: [],
											)}
										</select>
									</label>
								))}
								<Button type="submit" size="sm">
									Saglabāt norīkojumu
								</Button>
							</form>
						) : (
							<p className="mt-2 text-sm text-muted-foreground">
								Vispirms apstiprini darbiniekus projekta komandā.
							</p>
						)}
					</details>
				)}
			</header>
			<div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border bg-card p-3">
				<form action={href} className="flex flex-wrap items-end gap-2">
					<input type="hidden" name="status" value={status} />
					<label
						htmlFor={`inspection-week-${siteId}`}
						className="grid gap-1 text-sm"
					>
						Pārskata nedēļa
						<Input
							id={`inspection-week-${siteId}`}
							name="week"
							type="date"
							defaultValue={week}
						/>
					</label>
					<Button type="submit" variant="outline" size="sm">
						Rādīt nedēļu
					</Button>
				</form>
				<p className="text-sm text-muted-foreground">
					{dateLabel(start)} – {dateLabel(sunday)}
				</p>
				{manager && (
					<Button asChild size="sm" variant="outline">
						<a
							href={`/api/sites/${siteId}/inspections/export?week=${week}`}
							download
						>
							<Download aria-hidden="true" />
							Apstiprinātās XLSX
						</a>
					</Button>
				)}
			</div>
			{notice && (
				<output className="block rounded-lg border bg-muted/40 px-3 py-2 text-sm">
					{notice}
				</output>
			)}
			<nav
				aria-label="Pārbaudes statuss"
				className="flex flex-wrap items-center gap-2"
			>
				{filters.map(({ key, label }) => (
					<Button
						key={key}
						asChild
						size="sm"
						variant={status === key ? "default" : "outline"}
					>
						<Link
							href={filterHref(key, 1)}
							aria-current={status === key ? "page" : undefined}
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
						<details
							id={report.id}
							key={report.id}
							className="group scroll-mt-24"
						>
							<summary className="grid cursor-pointer list-none grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-muted/50 sm:grid-cols-[5.5rem_7.5rem_1fr_auto_auto] [&::-webkit-details-marker]:hidden">
								<span className="font-mono text-sm font-semibold tabular-nums">
									{inspectionNumber(report.number)}
								</span>
								<time
									dateTime={dateString(report.inspectionDate)}
									className="text-sm text-muted-foreground"
								>
									{dateLabel(report.inspectionDate)}
								</time>
								<span className="col-span-2 row-start-2 min-w-0 truncate text-sm font-medium sm:col-auto sm:row-auto">
									{report.supplier}
								</span>
								<Badge
									variant="outline"
									className={
										report.approvedAt
											? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
											: "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-300"
									}
								>
									{report.approvedAt ? "Apstiprināta" : "Gaida apstiprinājumu"}
								</Badge>
								<ChevronDown
									aria-hidden="true"
									className="ml-auto size-4 text-muted-foreground motion-safe:transition-transform group-open:rotate-180"
								/>
							</summary>
							<div className="space-y-4 border-t bg-muted/20 p-4">
								<dl className="grid gap-3 text-sm sm:grid-cols-2">
									<div>
										<dt className="text-muted-foreground">Sastādītājs</dt>
										<dd className="font-medium">{report.submittedBy}</dd>
									</div>
									<div>
										<dt className="text-muted-foreground">Rezultāts</dt>
										<dd className="font-medium">
											{inspectionProblemNames(report.problems)}
										</dd>
									</div>
								</dl>
								{report.description && (
									<p className="whitespace-pre-wrap break-words text-sm">
										{report.description}
									</p>
								)}
								{report.photos.length > 0 && (
									<ul
										aria-label="Pārbaudes foto"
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
								{manager && (
									<>
										{report.photos.length < 6 && (
											<form
												method="post"
												encType="multipart/form-data"
												action={`/api/sites/${siteId}/inspections/${report.id}/photos`}
												className="flex flex-wrap items-end gap-2"
											>
												<label
													htmlFor={`inspection-photo-${report.id}`}
													className="grid gap-1 text-sm"
												>
													Pievienot foto (līdz 3 MB)
													<Input
														id={`inspection-photo-${report.id}`}
														type="file"
														name="photo"
														accept="image/jpeg,image/png,image/webp"
														required
														className="max-w-xs"
													/>
												</label>
												<Button type="submit" size="sm" variant="outline">
													Augšupielādēt
												</Button>
											</form>
										)}
										<form
											action={reviewSbStommeInspection.bind(
												null,
												siteId,
												report.id,
												report.updatedAt.toISOString(),
												week,
											)}
											className="grid gap-3"
										>
											<div className="grid gap-3 sm:grid-cols-2">
												<label
													htmlFor={`inspection-supplier-${report.id}`}
													className="grid gap-1 text-sm"
												>
													Piegādātājs
													<Input
														id={`inspection-supplier-${report.id}`}
														name="supplier"
														defaultValue={report.supplier}
														maxLength={100}
														required
													/>
												</label>
												<label
													htmlFor={`inspection-date-${report.id}`}
													className="grid gap-1 text-sm"
												>
													Pārbaudes datums
													<Input
														id={`inspection-date-${report.id}`}
														name="inspection_date"
														type="date"
														max={inspectionToday()}
														defaultValue={dateString(report.inspectionDate)}
														required
													/>
												</label>
											</div>
											<fieldset className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
												<legend className="px-1 text-sm font-medium">
													Pārbaudes rezultāts
												</legend>
												{inspectionProblemOptions().map(({ id, title }) => (
													<label
														key={id}
														className="flex items-center gap-2 text-sm"
													>
														<input
															type="checkbox"
															name="problems"
															value={id}
															defaultChecked={
																id === "none"
																	? report.problems.length === 0
																	: report.problems.includes(id)
															}
														/>
														{title}
													</label>
												))}
											</fieldset>
											<label
												htmlFor={`inspection-description-${report.id}`}
												className="grid gap-1 text-sm"
											>
												Apraksts
												<Textarea
													id={`inspection-description-${report.id}`}
													name="description"
													defaultValue={report.description}
													maxLength={1000}
												/>
											</label>
											<div className="flex flex-wrap gap-2">
												<Button
													type="submit"
													name="intent"
													value="save"
													variant="outline"
													size="sm"
												>
													Saglabāt pārskatīšanai
												</Button>
												<Button
													type="submit"
													name="intent"
													value="approve"
													size="sm"
												>
													Saglabāt un apstiprināt
												</Button>
											</div>
										</form>
									</>
								)}
							</div>
						</details>
					))}
				</div>
			) : (
				<div className="rounded-xl border border-dashed px-4 py-12 text-center">
					<ClipboardCheck
						aria-hidden="true"
						className="mx-auto mb-2 size-6 text-muted-foreground"
					/>
					<p className="text-sm font-medium">
						Šajā nedēļā nav atbilstošu pārbaužu.
					</p>
				</div>
			)}
			{lastPage > 1 && (
				<nav
					aria-label="Pārbaužu lapas"
					className="flex items-center justify-between gap-2 text-sm"
				>
					{page > 1 ? (
						<Button asChild size="sm" variant="outline">
							<Link href={filterHref(status, page - 1)}>Iepriekšējā</Link>
						</Button>
					) : (
						<span />
					)}
					<span>
						{page} no {lastPage}
					</span>
					{page < lastPage ? (
						<Button asChild size="sm" variant="outline">
							<Link href={filterHref(status, page + 1)}>Nākamā</Link>
						</Button>
					) : (
						<span />
					)}
				</nav>
			)}
		</main>
	);
}
