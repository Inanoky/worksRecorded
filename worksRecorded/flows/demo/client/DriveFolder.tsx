import { ExternalLink, FolderOpen, Settings2 } from "lucide-react";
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

const key = `worksrecorded:${DEMO_SITE_ID}:contracts:drive`;
export function folderLink(value: string) {
	try {
		const url = new URL(value.trim());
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
export function DriveFolder() {
	const [link, setLink] = useState(() => {
		try {
			return folderLink(localStorage.getItem(key) ?? "");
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
						<FolderOpen />
						Google Drive <ExternalLink />
					</a>
				</Button>
			)}
			<Button
				variant="outline"
				aria-label={
					link ? "Mainīt Google Drive mapi" : "Pievienot Google Drive mapi"
				}
				onClick={() => {
					setError("");
					setOpen(true);
				}}
			>
				{link ? (
					<Settings2 />
				) : (
					<>
						<FolderOpen />
						Google Drive
					</>
				)}
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent>
					<DialogTitle>Google Drive mape</DialogTitle>
					<DialogDescription>
						Ielīmējiet koplietotās mapes saiti. Faili atvērsies Google Drive.
						Saite saglabājas tikai šajā pārlūkā.
					</DialogDescription>
					<form
						className="grid gap-4"
						onSubmit={(event) => {
							event.preventDefault();
							const url = folderLink(
								String(new FormData(event.currentTarget).get("folder")),
							);
							if (!url) {
								setError("Ievadiet derīgu Google Drive mapes saiti.");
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
							placeholder="https://drive.google.com/drive/folders/…"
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
