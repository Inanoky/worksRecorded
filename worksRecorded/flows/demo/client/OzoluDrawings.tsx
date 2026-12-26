import { Download, ExternalLink, FileText, Layers } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DefaultConstructionForma2PdfPreview } from "@/flows/default-construction/frontend/DefaultConstructionForma2PdfPreview";
import { navigate } from "./navigation";
import type { LocalData } from "./store";

type Sheet = { id: string; name: string; location?: string };

export function OzoluDrawings({
	data,
	active,
}: {
	data: LocalData;
	active: boolean;
}) {
	const [selected, select] = useState("");
	const [query, search] = useState("");
	const drawings: Sheet[] = data.snapshot.index.drawings;
	const matches = drawings.filter((d) =>
		[d.name, d.location]
			.join(" ")
			.toLocaleLowerCase("lv")
			.includes(query.trim().toLocaleLowerCase("lv")),
	);
	const current = matches.find((d) => d.id === selected) ?? matches[0];
	const url: string | undefined =
		current && data.documents.find((d) => d.id === current.id)?.url;
	const pdf =
		url &&
		/^(?:\/demo\/[\w.-]+\.pdf$|data:application\/pdf;base64,|blob:)/i.test(url)
			? url
			: null;
	return (
		<div className="space-y-5">
			<header className="flex items-center justify-between gap-3 flex-wrap">
				<h1 className="text-2xl font-semibold tracking-tight">Projekts</h1>
				<Button variant="outline" onClick={() => navigate("visual")}>
					<Layers /> Plānošana
				</Button>
			</header>
			<div className="grid overflow-hidden rounded-xl border bg-card lg:grid-cols-[20rem_1fr]">
				<aside className="min-w-0 border-b lg:border-b-0 lg:border-r">
					<div className="space-y-3 p-4">
						<h2 className="font-semibold">Rasējumi · {matches.length}</h2>
						<Input
							type="search"
							aria-label="Meklēt rasējumus"
							placeholder="Nosaukums vai stāvs"
							value={query}
							onChange={(event) => search(event.target.value)}
						/>
					</div>
					<div className="max-h-52 overflow-y-auto lg:max-h-[60dvh]">
						{matches.map((sheet) => (
							<button
								type="button"
								className="flex gap-3 w-full items-start border-t p-4 text-left text-sm hover:bg-muted aria-current:bg-emerald-50 aria-current:text-emerald-900 dark:aria-current:bg-emerald-950 dark:aria-current:text-emerald-100"
								key={sheet.id}
								aria-current={current === sheet ? "true" : undefined}
								onClick={() => select(sheet.id)}
							>
								<FileText className="mt-0.5 size-4 shrink-0" />
								<span className="break-words">
									{sheet.name}
									<span className="block mt-1 text-xs text-muted-foreground">
										{sheet.location}
									</span>
								</span>
							</button>
						))}
					</div>
				</aside>
				<div className="min-w-0">
					{current && pdf ? (
						<>
							<div className="flex items-center justify-between gap-3 border-b px-4 py-2 text-sm">
								<span className="truncate font-medium">{current.name}</span>
								<div className="flex items-center gap-1">
									{pdf.startsWith("/demo/") && (
										<Button variant="ghost" size="icon" asChild>
											<a
												href={pdf}
												target="_blank"
												rel="noopener noreferrer"
												aria-label="Atvērt rasējumu jaunā cilnē"
												title="Atvērt rasējumu jaunā cilnē"
											>
												<ExternalLink />
											</a>
										</Button>
									)}
									<Button variant="outline" size="sm" asChild>
										<a href={pdf} download={current.name}>
											<Download /> Lejupielādēt
										</a>
									</Button>
								</div>
							</div>
							<div className="relative min-h-96 h-[calc(100dvh-14rem)] bg-muted/40">
								{active && (
									<DefaultConstructionForma2PdfPreview
										key={current.id}
										url={pdf}
										title={current.name}
										documentLabel={`Rasējuma priekšskatījums · ${current.name}`}
										isLatvian
									/>
								)}
							</div>
						</>
					) : (
						<p className="p-10 text-center text-sm text-muted-foreground">
							{current
								? "Rasējuma fails nav pieejams."
								: "Rasējumi nav atrasti."}
						</p>
					)}
				</div>
			</div>
		</div>
	);
}
