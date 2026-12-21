"use client";

import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateSbStommeDeviationSettings } from "@/server/actions/sbstomme-deviations";

export function SbStommeDeviationSettings({
	siteId,
	settings,
}: {
	siteId: string;
	settings: { address: string; currency: "EUR" | "SEK" };
}) {
	const id = useId();
	const [address, setAddress] = useState(settings.address);
	const [currency, setCurrency] = useState(settings.currency);
	const [saving, setSaving] = useState(false);

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (saving) return;
		const input = new FormData(event.currentTarget);
		setSaving(true);
		try {
			await updateSbStommeDeviationSettings(siteId, input);
			toast.success("Iestatījumi saglabāti.");
		} catch {
			toast.error("Neizdevās saglabāt neatbilstību iestatījumus.");
		} finally {
			setSaving(false);
		}
	}

	return (
		<section className="space-y-4 px-4 sm:px-6">
			<h2 className="text-xl font-semibold">Neatbilstību iestatījumi</h2>
			<p className="text-sm text-muted-foreground">
				Projekta adrese un valūta WhatsApp neatbilstību ziņojumiem.
			</p>
			<form onSubmit={save} className="grid max-w-xl gap-3">
				<label htmlFor={`${id}-address`} className="grid gap-1 text-sm">
					Projekta adrese
					<Input
						id={`${id}-address`}
						name="address"
						maxLength={250}
						value={address}
						onChange={(event) => setAddress(event.target.value)}
					/>
				</label>
				<label htmlFor={`${id}-currency`} className="grid gap-1 text-sm">
					Izmaksu valūta
					<select
						id={`${id}-currency`}
						name="currency"
						value={currency}
						onChange={(event) =>
							setCurrency(event.target.value === "EUR" ? "EUR" : "SEK")
						}
						className="h-9 rounded-md border bg-background px-2 text-sm"
					>
						<option value="SEK">SEK</option>
						<option value="EUR">EUR</option>
					</select>
				</label>
				<div>
					<Button type="submit" size="sm" disabled={saving}>
						Saglabāt iestatījumus
					</Button>
				</div>
			</form>
		</section>
	);
}
