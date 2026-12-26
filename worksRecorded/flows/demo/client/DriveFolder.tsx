import { ExternalLink, Settings2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DEMO_SITE_ID } from "../constants";

type Provider = "drive" | "sharepoint";
const providers = {
	drive: {
		name: "Google Drive",
		placeholder: "https://drive.google.com/drive/folders/…",
	},
	sharepoint: {
		name: "SharePoint",
		placeholder: "https://uznemums.sharepoint.com/:f:/s/…",
	},
};

function FolderIcon({ provider }: { provider: Provider }) {
	return provider === "drive" ? (
		<svg aria-hidden="true" viewBox="0 0 24 22">
			<path fill="#00ac47" d="M0 14 7.5 1l4 7L8 15H0Z" />
			<path fill="#ffba00" d="M16.5 1 24 14l-4 7-8-13Z" />
			<path fill="#00832d" d="M7.5 1h9L12 8.5Z" />
			<path fill="#2684fc" d="m8 14 8 .01 4 7H4Z" />
			<path fill="#0066da" d="M0 14h8l-4 7Z" />
			<path fill="#ea4335" d="M16 14h8l-4 7Z" />
		</svg>
	) : (
		<svg aria-hidden="true" viewBox="0 0 24 24">
			<circle cx="13" cy="7.5" r="7" fill="#036c70" />
			<circle cx="18" cy="13" r="6" fill="#1a9ba1" />
			<circle cx="13" cy="18.5" r="5" fill="#37c6d0" />
			<rect x="0" y="6" width="13" height="13" rx="1.5" fill="#007c82" />
			<path
				d="M9 10c-1.6-1.45-4.9-.94-4.9.9 0 2.15 4.9 1.17 4.9 3.35 0 1.9-3.1 2.5-5 .9"
				fill="none"
				stroke="white"
				strokeWidth="1.55"
				strokeLinecap="round"
			/>
		</svg>
	);
}
export function folderLink(value: string, provider: Provider = "drive") {
	try {
		const url = new URL(value.trim());
		if (provider === "sharepoint") {
			if (
				url.protocol !== "https:" ||
				url.username ||
				url.password ||
				url.port ||
				!/^([a-z0-9-]+\.)+sharepoint\.com$/i.test(url.hostname)
			)
				return "";
			return /^\/(?::f:\/|sites\/|teams\/|personal\/|Shared(?:%20| )Documents\/).+/i.test(
				url.pathname,
			)
				? url.href
				: "";
		}
		if (
			url.origin !== "https://drive.google.com" ||
			url.username ||
			url.password ||
			!/^\/drive\/(?:u\/\d+\/)?folders\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)
		)
			return "";
		return url.href;
	} catch {
		return "";
	}
}
export function DriveFolder({
	provider = "drive",
}: {
	provider?: Provider;
} = {}) {
	const key = `worksrecorded:${DEMO_SITE_ID}:contracts:${provider}`;
	const { name, placeholder } = providers[provider];
	const [link, setLink] = useState(() => {
		try {
			return folderLink(localStorage.getItem(key) ?? "", provider);
		} catch {
			return "";
		}
	});
	const [open, setOpen] = useState(false);
	const [error, setError] = useState("");
	function save(value: string) {
		try {
			if (value) localStorage.setItem(key, value);
			else localStorage.removeItem(key);
			setLink(value);
			setOpen(false);
		} catch {
			setError("Neizdevās saglabāt saiti šajā pārlūkā.");
		}
	}
	return (
		<div className="flex items-center gap-1">
			{link && (
				<Button asChild variant="outline">
					<a href={link} target="_blank" rel="noopener noreferrer">
						<FolderIcon provider={provider} />
						{name} <ExternalLink />
					</a>
				</Button>
			)}
			<Button
				variant="outline"
				aria-label={`${link ? "Mainīt" : "Pievienot"} ${name} mapi`}
				onClick={() => {
					setError("");
					setOpen(true);
				}}
			>
				{link ? (
					<Settings2 />
				) : (
					<>
						<FolderIcon provider={provider} />
						{name}
					</>
				)}
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent>
					<DialogTitle>{name} mape</DialogTitle>
					<DialogDescription>
						Ielīmējiet koplietotās mapes saiti. Faili atvērsies {name}. Saite
						saglabājas tikai šajā pārlūkā.
					</DialogDescription>
					<form
						className="grid gap-4"
						onSubmit={(event) => {
							event.preventDefault();
							const url = folderLink(
								String(new FormData(event.currentTarget).get("folder")),
								provider,
							);
							if (!url) {
								setError(`Ievadiet derīgu ${name} mapes saiti.`);
								return;
							}
							save(url);
						}}
					>
						<Input
							name="folder"
							type="url"
							required
							aria-label="Mapes saite"
							placeholder={placeholder}
							defaultValue={link}
						/>
						{error && (
							<p role="alert" className="text-sm text-destructive">
								{error}
							</p>
						)}
						<DialogFooter>
							{link && (
								<Button
									type="button"
									variant="outline"
									onClick={() => save("")}
								>
									Noņemt saiti
								</Button>
							)}
							<Button type="submit">Saglabāt</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</div>
	);
}
