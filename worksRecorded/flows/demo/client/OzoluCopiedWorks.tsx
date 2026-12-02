import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	DEMO_BIS_PRODUCTION_ORIGIN,
	type DemoCopiedWork,
} from "../bis-settings";

const dates = new Intl.DateTimeFormat("lv-LV", {
	day: "numeric",
	month: "numeric",
	year: "numeric",
	timeZone: "Europe/Riga",
});
const quantities = new Intl.NumberFormat("lv-LV");

export function OzoluCopiedWorks({ records }: { records: DemoCopiedWork[] }) {
	return (
		<Card className="mx-auto mb-4 w-full max-w-[1640px] gap-3">
			<CardHeader>
				<CardTitle>Pārkopētie darbi no Stirnu 33</CardTitle>
			</CardHeader>
			<CardContent>
				<Table aria-label="Pārkopētie darbi no Stirnu 33">
					<TableHeader>
						<TableRow>
							<TableHead>Datums</TableHead>
							<TableHead>Lokācija</TableHead>
							<TableHead>Darbi</TableHead>
							<TableHead className="text-right">Daudzums</TableHead>
							<TableHead>Mērv.</TableHead>
							<TableHead>Komentāri</TableHead>
							<TableHead>BIS</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{records.map((record) => (
							<TableRow key={record.id}>
								<TableCell>{dates.format(new Date(record.date))}</TableCell>
								<TableCell>{record.location ?? "—"}</TableCell>
								<TableCell className="min-w-52 whitespace-normal font-medium">
									{record.work}
								</TableCell>
								<TableCell className="text-right tabular-nums">
									{record.quantity == null
										? "—"
										: quantities.format(record.quantity)}
								</TableCell>
								<TableCell>{record.unit ?? "—"}</TableCell>
								<TableCell className="min-w-64 whitespace-normal">
									{record.description ?? "—"}
								</TableCell>
								<TableCell>
									<Button asChild variant="outline" size="sm">
										<a
											href={`${DEMO_BIS_PRODUCTION_ORIGIN}/bisp/lv/portal/logbooks/performed_works/${encodeURIComponent(record.bisId)}/edit`}
											target="_blank"
											rel="noopener noreferrer"
										>
											Atvērt BIS
											<ExternalLink aria-hidden="true" />
										</a>
									</Button>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</CardContent>
		</Card>
	);
}
