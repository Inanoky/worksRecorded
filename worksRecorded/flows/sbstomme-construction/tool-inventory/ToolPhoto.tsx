"use client";

import { Camera, ImageOff, ImagePlus } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { type InventoryTool, maxToolPhotoBytes } from "./model";

function photoUrl(
	endpoint: string,
	tool: InventoryTool,
	size: "thumbnail" | "preview",
) {
	return (
		endpoint +
		"?toolId=" +
		encodeURIComponent(tool.id) +
		"&photo=" +
		size +
		"&v=" +
		encodeURIComponent(tool.photoUpdatedAt ?? "")
	);
}

export function ToolThumbnail({
	tool,
	endpoint,
	onEdit,
}: {
	tool: InventoryTool;
	endpoint: string;
	onEdit: () => void;
}) {
	const [show, setShow] = useState(false);
	const [failed, setFailed] = useState(false);
	const title = [tool.name, tool.serialNumber].filter(Boolean).join(" · ");
	const available = Boolean(tool.photoUpdatedAt);
	if (!available && tool.writtenOffAt)
		return (
			<span
				className="flex size-11 items-center justify-center rounded-md bg-muted text-muted-foreground"
				role="img"
				aria-label="Nav foto"
			>
				<ImageOff className="size-4" />
			</span>
		);
	return (
		<>
			<button
				type="button"
				className="group flex size-11 items-center justify-center overflow-hidden rounded-md border bg-muted/40 text-muted-foreground transition hover:border-foreground/40 hover:bg-muted hover:text-foreground focus-visible:ring-2"
				aria-label={
					(available ? "Apskatīt foto — " : "Pievienot foto — ") + title
				}
				title={available ? "Apskatīt foto" : "Pievienot foto"}
				onClick={() => (available ? setShow(true) : onEdit())}
			>
				{available ? (
					failed ? (
						<ImageOff className="size-4" />
					) : (
						<img
							src={photoUrl(endpoint, tool, "thumbnail")}
							width={44}
							height={44}
							loading="lazy"
							decoding="async"
							alt=""
							className="size-full object-contain"
							onError={() => setFailed(true)}
						/>
					)
				) : (
					<ImagePlus className="size-4" />
				)}
			</button>
			{show && (
				<Dialog open onOpenChange={setShow}>
					<DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
						<DialogHeader>
							<DialogTitle>{tool.name}</DialogTitle>
							<DialogDescription>
								{[tool.manufacturer, tool.model, tool.serialNumber]
									.filter(Boolean)
									.join(" · ") || "Instrumenta foto"}
							</DialogDescription>
						</DialogHeader>
						<img
							src={photoUrl(endpoint, tool, "preview")}
							alt={title}
							className="max-h-[65dvh] w-full rounded-lg bg-muted/30 object-contain"
						/>
						{!tool.writtenOffAt && (
							<Button
								variant="outline"
								className="justify-self-end"
								onClick={() => {
									setShow(false);
									onEdit();
								}}
							>
								<Camera />
								Mainīt foto
							</Button>
						)}
					</DialogContent>
				</Dialog>
			)}
		</>
	);
}

export function ToolPhotoInput({
	tool,
	endpoint,
	photo,
	onChange,
}: {
	tool: InventoryTool | null;
	endpoint: string;
	photo: File | null | undefined;
	onChange: (photo: File | null | undefined) => void;
}) {
	const id = useId();
	const [local, setLocal] = useState("");
	const [error, setError] = useState("");
	useEffect(() => {
		if (!photo) return;
		const url = URL.createObjectURL(photo);
		setLocal(url);
		return () => URL.revokeObjectURL(url);
	}, [photo]);
	const src = photo
		? local
		: photo === undefined && tool?.photoUpdatedAt
			? photoUrl(endpoint, tool, "preview")
			: "";
	return (
		<div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
			{src ? (
				<img
					src={src}
					className="size-20 rounded-md bg-muted object-contain"
					alt="Instrumenta foto"
				/>
			) : (
				<div className="flex size-16 items-center justify-center rounded-md bg-muted text-muted-foreground">
					<Camera />
				</div>
			)}
			<div className="min-w-0 flex-1 space-y-1">
				<p className="text-sm font-medium">
					{photo === null ? "Foto tiks noņemts" : "Instrumenta foto"}
				</p>
				<p className="text-xs text-muted-foreground">
					JPG, PNG vai WebP līdz 4 MB
				</p>
				<div className="flex flex-wrap items-center gap-2">
					<input
						id={id}
						className="peer sr-only"
						type="file"
						accept="image/jpeg,image/png,image/webp"
						onChange={(event) => {
							const file = event.target.files?.[0];
							event.target.value = "";
							if (!file) return;
							if (
								!file.size ||
								file.size > maxToolPhotoBytes ||
								!["image/jpeg", "image/png", "image/webp"].includes(file.type)
							) {
								setError("Izvēlieties JPG, PNG vai WebP failu līdz 4 MB.");
								return;
							}
							setError("");
							onChange(file);
						}}
					/>
					<label
						htmlFor={id}
						className="cursor-pointer rounded-md border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted peer-focus-visible:ring-2"
					>
						{src ? "Mainīt foto" : "Pievienot foto"}
					</label>
					{photo !== undefined ? (
						<Button
							size="sm"
							type="button"
							variant="ghost"
							onClick={() => {
								setError("");
								onChange(undefined);
							}}
						>
							Atcelt izmaiņas
						</Button>
					) : src ? (
						<Button
							size="sm"
							type="button"
							variant="ghost"
							className="text-destructive"
							onClick={() => {
								setError("");
								onChange(null);
							}}
						>
							Noņemt foto
						</Button>
					) : null}
				</div>
				{error && (
					<p role="alert" className="text-xs text-destructive">
						{error}
					</p>
				)}
			</div>
		</div>
	);
}
