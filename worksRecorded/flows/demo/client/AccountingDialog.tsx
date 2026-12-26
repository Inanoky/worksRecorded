import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApprovalStatus } from "./ApprovalStatus";
import {
	type AccountingCommand,
	type AccountRow,
	defaultDeadline,
} from "./accounting";
import { navigate } from "./navigation";
import { money } from "./offer";
import { dateLabel } from "./project";

type Submit = (command: AccountingCommand, message: string) => void;

function NewBill({ today, submit }: { today: string; submit: Submit }) {
	const [date, setDate] = useState(today);
	const [due, setDue] = useState(defaultDeadline(today));
	return (
		<form
			className="grid gap-4 text-sm sm:grid-cols-2"
			onSubmit={(event) => {
				event.preventDefault();
				const fields = new FormData(event.currentTarget);
				submit(
					{
						type: "bill",
						date,
						due,
						number: String(fields.get("number")),
						amount: String(fields.get("amount")),
						subject: String(fields.get("subject")),
					},
					"Rēķins pievienots.",
				);
			}}
		>
			<label htmlFor="ozolu-bill-number" className="space-y-1">
				Rēķina numurs
				<Input
					id="ozolu-bill-number"
					required
					name="number"
					maxLength={60}
					placeholder="OZ-R-003"
				/>
			</label>
			<label htmlFor="ozolu-bill-amount" className="space-y-1">
				Summa, EUR
				<Input
					id="ozolu-bill-amount"
					name="amount"
					required
					inputMode="decimal"
					placeholder="0,00"
				/>
			</label>
			<label htmlFor="ozolu-bill-date" className="space-y-1">
				Rēķina datums
				<Input
					id="ozolu-bill-date"
					type="date"
					required
					value={date}
					max={today}
					onChange={(event) => {
						const next = event.target.value;
						if (due === defaultDeadline(date)) setDue(defaultDeadline(next));
						setDate(next);
					}}
				/>
			</label>
			<label htmlFor="ozolu-bill-due" className="space-y-1">
				Apmaksas termiņš
				<Input
					id="ozolu-bill-due"
					type="date"
					required
					value={due}
					min={date}
					onChange={(event) => setDue(event.target.value)}
				/>
			</label>
			<label htmlFor="ozolu-bill-subject" className="space-y-1 sm:col-span-2">
				Apraksts
				<Input
					id="ozolu-bill-subject"
					name="subject"
					required
					maxLength={200}
					placeholder="Darbu posms vai akta numurs"
				/>
			</label>
			<Button className="sm:col-span-2" type="submit">
				Pievienot rēķinu
			</Button>
		</form>
	);
}

function BillDetails({
	row,
	today,
	submit,
}: {
	row: AccountRow;
	today: string;
	submit: Submit;
}) {
	const [due, setDue] = useState(row.due);
	const [undo, setUndo] = useState<string>();
	const expense = row.approval !== null;
	return (
		<div className="space-y-5 text-sm">
			<dl className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-3 tabular-nums">
				{[
					["Summa", money(row.cents)],
					[expense ? "Samaksāts" : "Saņemts", money(row.paid)],
					["Atlikums", money(row.remaining)],
				].map(([label, value]) => (
					<div key={label}>
						<dt className="text-xs text-muted-foreground">{label}</dt>
						<dd className="mt-1 font-semibold">{value}</dd>
					</div>
				))}
			</dl>
			{row.approval && (
				<div className="flex flex-wrap items-center justify-between gap-2">
					<ApprovalStatus status={row.approval} />
					<Button
						variant="outline"
						size="sm"
						onClick={() => navigate("invoices", row.id)}
					>
						Atvērt sadaļā Rēķini
					</Button>
				</div>
			)}
			<form
				className="flex flex-wrap items-end gap-2"
				onSubmit={(event) => {
					event.preventDefault();
					submit(
						{ type: "deadline", invoiceId: row.id, due },
						"Apmaksas termiņš saglabāts.",
					);
				}}
			>
				<label htmlFor="ozolu-edit-due" className="min-w-0 flex-1 space-y-1">
					Apmaksas termiņš
					<Input
						id="ozolu-edit-due"
						type="date"
						className={row.overdue ? "text-red-700 dark:text-red-400" : ""}
						min={row.date}
						required
						value={due}
						onChange={(event) => setDue(event.target.value)}
					/>
				</label>
				<Button variant="outline" type="submit" disabled={due === row.due}>
					Saglabāt termiņu
				</Button>
			</form>
			{row.remaining > 0 &&
				(row.payable ? (
					<form
						className="grid gap-3 border-t pt-4 sm:grid-cols-2"
						onSubmit={(event) => {
							event.preventDefault();
							const fields = new FormData(event.currentTarget);
							submit(
								{
									type: "payment",
									invoiceId: row.id,
									date: String(fields.get("date")),
									amount: String(fields.get("amount")),
								},
								expense ? "Maksājums reģistrēts." : "Saņemtā summa reģistrēta.",
							);
						}}
					>
						<label htmlFor="ozolu-payment-date" className="space-y-1">
							Maksājuma datums
							<Input
								id="ozolu-payment-date"
								name="date"
								type="date"
								required
								min={row.date}
								max={today}
								defaultValue={today}
							/>
						</label>
						<label htmlFor="ozolu-payment-amount" className="space-y-1">
							Maksājuma summa, EUR
							<Input
								id="ozolu-payment-amount"
								key={row.remaining}
								name="amount"
								inputMode="decimal"
								required
								defaultValue={(row.remaining / 100)
									.toFixed(2)
									.replace(".", ",")}
							/>
						</label>
						<Button
							type="submit"
							className="sm:col-span-2"
							disabled={due !== row.due}
						>
							{expense ? "Reģistrēt apmaksu" : "Reģistrēt saņemto maksājumu"}
						</Button>
					</form>
				) : (
					<p className="rounded-md bg-muted/50 p-3 text-muted-foreground">
						Apmaksu var reģistrēt tikai pēc rēķina apstiprināšanas.
					</p>
				))}
			{row.payments.length > 0 && (
				<div className="space-y-2 border-t pt-4">
					<h3 className="font-semibold">Maksājumu vēsture</h3>
					{row.payments.map((p) => (
						<div key={p.id} className="flex flex-wrap items-center gap-2">
							<span className="text-muted-foreground">{dateLabel(p.date)}</span>
							<span className="mr-auto tabular-nums">{money(p.cents)}</span>
							{undo === p.id ? (
								<>
									<Button
										size="sm"
										variant="ghost"
										onClick={() => setUndo(undefined)}
									>
										Saglabāt ierakstu
									</Button>
									<Button
										size="sm"
										variant="destructive"
										onClick={() =>
											submit(
												{ type: "undo", invoiceId: row.id, paymentId: p.id },
												"Maksājuma ieraksts atcelts.",
											)
										}
									>
										Apstiprināt atcelšanu
									</Button>
								</>
							) : (
								<Button size="sm" variant="ghost" onClick={() => setUndo(p.id)}>
									Atcelt ierakstu
								</Button>
							)}
						</div>
					))}
				</div>
			)}
		</div>
	);
}

export function AccountingDialog({
	row,
	customer,
	today,
	save,
	close,
}: {
	row?: AccountRow;
	customer: string;
	today: string;
	save: (command: AccountingCommand) => void;
	close: () => void;
}) {
	const [error, setError] = useState("");
	const submit: Submit = (command, message) => {
		try {
			save(command);
			setError("");
			toast.success(message);
			if (command.type === "bill" || command.type === "payment") close();
		} catch (e) {
			setError(e instanceof Error ? e.message : "Neizdevās saglabāt izmaiņas.");
		}
	};
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
				<DialogHeader>
					<DialogTitle className="break-words">
						{row ? `Rēķins ${row.number}` : "Jauns rēķins pasūtītājam"}
					</DialogTitle>
					<DialogDescription className="break-words">
						{row
							? [
									row.approval === null ? customer : null,
									row.subject,
									row.date ? dateLabel(row.date) : null,
								]
									.filter(Boolean)
									.join(" · ")
							: customer}
					</DialogDescription>
				</DialogHeader>
				{row ? (
					<BillDetails row={row} submit={submit} today={today} />
				) : (
					<NewBill today={today} submit={submit} />
				)}
				{error && (
					<p role="alert" className="text-sm text-destructive">
						{error}
					</p>
				)}
				<p className="text-xs text-muted-foreground">
					Ieraksti glabājas tikai šajā pārlūkā. Rēķini netiek nosūtīti un bankas
					pārskaitījumi netiek veikti.
				</p>
			</DialogContent>
		</Dialog>
	);
}
