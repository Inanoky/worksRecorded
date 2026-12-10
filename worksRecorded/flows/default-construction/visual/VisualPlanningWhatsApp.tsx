"use client";

import { Loader2, MessageCircle, UserRound, UsersRound } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { VisualWhatsAppConnectionControls } from "@/components/settings/VisualWhatsAppConnectionsCard";
import { VisualWhatsAppGroupsCard } from "@/components/settings/VisualWhatsAppGroupsCard";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { PlanningImage } from "./planning-image";
import type { VisualPlan } from "./planning-model";
import {
	LIMENI_TASK_REPORTING_NOTE,
	normalizePlanningWhatsAppMessage,
	normalizePlanningWhatsAppPhone,
	normalizePlanningWhatsAppSiteContact,
	PLANNING_WHATSAPP_MESSAGE_LIMIT,
	PLANNING_WHATSAPP_SITE_CONTACT_LABEL,
	PLANNING_WHATSAPP_SITE_CONTACT_LIMIT,
	type PlanningWhatsAppSiteContact,
	planningWhatsAppMessageWithReportingNote,
	planningWhatsAppTemplateMessage,
} from "./planning-whatsapp";
import { startPlanningWhatsAppSend } from "./planning-whatsapp-background-send";
import type { PlanningWhatsAppSendResult } from "./planning-whatsapp-send-client";
import type { VisualClientCache } from "./visual-client-cache";
import { WhatsAppGroupPicker } from "./WhatsAppGroupPicker";
import type { WasenderConnection } from "./wasender-connections-client";
import type { WhatsAppGroupConnection } from "./whatsapp-groups-client";

type PreviewImage = PlanningImage & { url: string };

export function VisualPlanningWhatsApp({
	siteId,
	active = true,
	cache,
	plan,
	imageKey,
	initialImages,
	createImages,
	contact,
	lastWhatsAppSiteContact,
	disabled,
	onSendResult,
}: {
	siteId: string;
	active?: boolean;
	cache: VisualClientCache;
	plan: VisualPlan;
	imageKey: string;
	initialImages?: PlanningImage[];
	createImages: (signal: AbortSignal) => Promise<PlanningImage[]>;
	contact?: { name: string; phone: string };
	lastWhatsAppSiteContact?: PlanningWhatsAppSiteContact | null;
	disabled: boolean;
	onSendResult?: (result: PlanningWhatsAppSendResult) => void;
}) {
	const [open, setOpen] = useState(false);
	const [message, setMessage] = useState("");
	const [siteContactDraft, setSiteContactDraft] = useState<string>();
	const [target, setTarget] = useState<"direct" | "group">("direct");
	const [connection, setConnection] = useState<WhatsAppGroupConnection | null>(
		() => cache.peekWhatsAppGroups() ?? null,
	);
	const [groupId, setGroupId] = useState("");
	const [linkedSenderId, setLinkedSenderId] = useState<string>();
	const [groupError, setGroupError] = useState(false);
	const groupRefresh = useRef(0);
	const groupOpen = open && target === "group";
	const [prepared, setPrepared] = useState<{
		key: string;
		images: PreviewImage[];
	}>({ key: "", images: [] });
	const [imageError, setImageError] = useState<string | null>(null);
	const [retry, setRetry] = useState(0);
	const creator = useRef(createImages);
	const initial = useRef(initialImages);
	useEffect(() => {
		creator.current = createImages;
		initial.current = initialImages;
	}, [createImages, initialImages]);
	useEffect(() => {
		if (!active) return;
		const controller = new AbortController();
		let urls: string[] = [];
		setImageError(null);
		setPrepared({ key: imageKey, images: [] });
		void (async () => {
			try {
				const images =
					retry === 0 && initial.current?.length
						? initial.current
						: await creator.current(controller.signal);
				controller.signal.throwIfAborted();
				const previews = images.map((image) => ({
					...image,
					url: URL.createObjectURL(image.blob),
				}));
				urls = previews.map((image) => image.url);
				setPrepared({ key: imageKey, images: previews });
			} catch {
				if (!controller.signal.aborted)
					setImageError("Neizdevās sagatavot attēlus.");
			}
		})();
		return () => {
			controller.abort();
			for (const url of urls) URL.revokeObjectURL(url);
		};
	}, [active, imageKey, retry]);
	const loadGroups = useCallback(
		(force: boolean) => {
			const request = ++groupRefresh.current;
			void cache.loadWhatsAppGroups({ force }).then(
				(next) => {
					if (request !== groupRefresh.current) return;
					setConnection(next);
					setGroupError(false);
				},
				() => {
					if (request === groupRefresh.current)
						setGroupError(!cache.peekWhatsAppGroups());
				},
			);
		},
		[cache],
	);
	useEffect(() => {
		if (!active) return;
		loadGroups(groupOpen);
		const refreshOnFocus = () => loadGroups(true);
		if (groupOpen) window.addEventListener("focus", refreshOnFocus);
		return () => {
			++groupRefresh.current;
			window.removeEventListener("focus", refreshOnFocus);
		};
	}, [active, groupOpen, loadGroups]);
	const refreshGroups = useCallback(() => {
		cache.setWhatsAppGroups();
		setConnection(null);
		setGroupError(false);
		loadGroups(true);
	}, [cache, loadGroups]);
	const afterConnection = useCallback(
		({ id }: WasenderConnection) => {
			setLinkedSenderId(id);
			refreshGroups();
		},
		[refreshGroups],
	);
	const images = prepared.key === imageKey ? prepared.images : [];
	const recipient = normalizePlanningWhatsAppPhone(contact?.phone ?? "");
	const readyConnection =
		connection?.status === "connected" &&
		(!linkedSenderId || linkedSenderId === connection.connectionId)
			? connection
			: null;
	const group =
		target === "group"
			? readyConnection?.groups.find((item) => item.id === groupId)
			: undefined;
	const groupSender = readyConnection?.phone;
	const showPlan =
		target === "direct" || Boolean(readyConnection?.groups.length);
	const showPhone =
		groupOpen &&
		!linkedSenderId &&
		connection?.status !== "unavailable" &&
		!readyConnection;
	const showGroupSetup =
		groupOpen &&
		!groupError &&
		connection &&
		connection.status !== "unavailable" &&
		!readyConnection?.groups.length &&
		(linkedSenderId || readyConnection);
	const canAddress =
		target === "direct" ? Boolean(recipient) : Boolean(group && groupSender);
	const siteContact =
		siteContactDraft ?? cache.peekWhatsAppSiteContact(lastWhatsAppSiteContact);
	const contactPreview = normalizePlanningWhatsAppSiteContact(siteContact);
	const outgoingMessage = planningWhatsAppMessageWithReportingNote(
		message,
		contactPreview,
	);
	const messageTooLong =
		outgoingMessage.length > PLANNING_WHATSAPP_MESSAGE_LIMIT;
	const id = useId();
	const sendDisabled =
		disabled ||
		!images.length ||
		!canAddress ||
		!outgoingMessage ||
		messageTooLong;
	function sendTask() {
		if (sendDisabled) return;
		setOpen(false);
		startPlanningWhatsAppSend(
			{
				siteId,
				planId: plan.id,
				planVersion: plan.version,
				recipient: target === "direct" ? (recipient ?? "") : "",
				...(group && groupSender
					? { group: { id: group.id, sender: groupSender } }
					: {}),
				message: planningWhatsAppMessageWithReportingNote(message),
				siteContact: contactPreview,
				clientRequestId: crypto.randomUUID(),
				images,
			},
			`${plan.work} · ${group?.name ?? contact?.name ?? recipient}`,
			(result) => {
				if (result.siteContact)
					cache.rememberWhatsAppSiteContact(result.siteContact);
				onSendResult?.(result);
			},
		);
	}
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (next) {
					setMessage(planningWhatsAppTemplateMessage(plan));
					setSiteContactDraft(undefined);
					setTarget("direct");
					setGroupId("");
					setLinkedSenderId(undefined);
				}
				setOpen(next);
			}}
		>
			<DialogTrigger asChild>
				<Button type="button" variant="outline" disabled={disabled}>
					<MessageCircle className="h-4 w-4" />
					Nosūtīt uzdevumu
				</Button>
			</DialogTrigger>
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-3xl">
				<DialogHeader className="shrink-0">
					<DialogTitle>Nosūtīt uzdevumu</DialogTitle>
					<DialogDescription className="sr-only">
						Darba uzdevums WhatsApp
					</DialogDescription>
				</DialogHeader>
				<div className="shrink-0 space-y-2 border-b pb-3">
					<p className="text-sm font-medium" id={`${id}-target`}>
						Nosūtīt uz
					</p>
					<fieldset
						aria-labelledby={`${id}-target`}
						className="flex flex-wrap gap-2"
					>
						<Button
							type="button"
							variant="outline"
							size="sm"
							aria-pressed={target === "direct"}
							className={
								target === "direct"
									? "border-primary bg-primary/10 text-primary"
									: undefined
							}
							onClick={() => setTarget("direct")}
						>
							<UserRound className="size-4" /> Kontaktpersona
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							aria-pressed={target === "group"}
							className={
								target === "group"
									? "border-primary bg-primary/10 text-primary"
									: undefined
							}
							onClick={() => setTarget("group")}
						>
							<UsersRound className="size-4" /> WhatsApp grupa
						</Button>
					</fieldset>
					{target === "direct" ? (
						<div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
							<span>
								Sūtītājs{" "}
								<strong className="font-medium text-foreground">
									ThermoWhite
								</strong>
							</span>
							{contact ? (
								<span>
									Saņēmējs{" "}
									<strong className="font-medium text-foreground">
										{contact.name}
									</strong>
									{recipient ? ` · +${recipient}` : ""}
								</span>
							) : null}
						</div>
					) : groupError ? (
						<div className="flex flex-wrap items-center gap-2">
							<p role="alert" className="text-sm text-destructive">
								Neizdevās ielādēt WhatsApp grupas.
							</p>
							<Button
								size="sm"
								type="button"
								variant="outline"
								onClick={refreshGroups}
							>
								Mēģināt vēlreiz
							</Button>
						</div>
					) : !connection && linkedSenderId ? (
						<output className="block text-sm text-muted-foreground">
							Ielādē projekta grupas…
						</output>
					) : readyConnection?.groups.length ? (
						<div className="grid items-center gap-2 sm:grid-cols-2">
							<WhatsAppGroupPicker
								groups={readyConnection.groups}
								value={groupId}
								disabled={disabled}
								onChange={setGroupId}
							/>
							<p className="text-sm text-muted-foreground">
								Sūtītājs{" "}
								<strong className="font-medium text-foreground">
									+{groupSender}
								</strong>{" "}
								· WaSenderAPI
							</p>
						</div>
					) : connection?.status === "unavailable" ? (
						<p className="text-sm text-muted-foreground">
							WhatsApp grupu integrācija vēl nav aktivizēta.
						</p>
					) : null}
				</div>
				{showPhone ? (
					<div className="min-h-0 overflow-y-auto">
						<VisualWhatsAppConnectionControls
							inline
							siteId={siteId}
							onConnected={afterConnection}
						/>
					</div>
				) : null}
				{showGroupSetup ? (
					<div className="min-h-0 overflow-y-auto">
						<VisualWhatsAppGroupsCard
							inline
							siteId={siteId}
							initialSenderId={linkedSenderId}
							onSaved={({ status, phone, groups, connectionId }) => {
								const next = { status, phone, groups, connectionId };
								++groupRefresh.current;
								cache.setWhatsAppGroups(next);
								setConnection(next);
								setLinkedSenderId(undefined);
								setGroupId(groups.length === 1 ? groups[0].id : "");
							}}
						/>
					</div>
				) : null}
				{showPlan ? (
					<div className="grid min-h-0 gap-4 overflow-y-auto sm:grid-cols-2">
						<div className="space-y-3">
							{!images.length && !imageError ? (
								<output
									aria-label="Attēlu sagatavošana"
									className="flex h-48 items-center justify-center rounded-lg border text-muted-foreground"
								>
									<Loader2 className="h-5 w-5 animate-spin" />
								</output>
							) : null}
							{images.map((image) => (
								<figure
									key={`${image.page}:${image.section ?? "zone"}`}
									className="overflow-hidden rounded-lg border"
								>
									<div className="relative h-52 w-full">
										<Image
											src={image.url}
											alt={
												image.section
													? `Sekcijas rasējums · ${image.section}`
													: `Uzdevuma zona · PDF lapa ${image.page}`
											}
											fill
											unoptimized
											className="object-contain"
											sizes="(max-width: 640px) 90vw, 360px"
										/>
									</div>
									<figcaption className="px-3 py-2 text-xs text-muted-foreground">
										{image.section
											? `Sekcija ${image.section}`
											: images.filter((image) => !image.section).length > 1
												? `Zona · ${image.page}. lapa`
												: "Zona"}
									</figcaption>
								</figure>
							))}
							{imageError ? (
								<div
									role="alert"
									className="space-y-2 text-sm text-destructive"
								>
									<p>{imageError}</p>
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => setRetry((value) => value + 1)}
									>
										Mēģināt vēlreiz
									</Button>
								</div>
							) : null}
						</div>
						<div className="space-y-3">
							{target === "direct" && !recipient ? (
								<p role="alert" className="text-sm text-destructive">
									Izvēlieties uzdevumam kontaktu ar WhatsApp numuru.
								</p>
							) : null}
							<div className="space-y-2">
								<Label htmlFor={`${id}-message`}>Ziņa</Label>
								<Textarea
									id={`${id}-message`}
									rows={8}
									value={message}
									aria-invalid={messageTooLong}
									onChange={(event) => setMessage(event.target.value)}
									onBlur={() =>
										setMessage(normalizePlanningWhatsAppMessage(message))
									}
								/>
								<div className="space-y-2">
									<Label htmlFor={`${id}-site-contact`}>
										{PLANNING_WHATSAPP_SITE_CONTACT_LABEL}
									</Label>
									<Input
										id={`${id}-site-contact`}
										value={siteContact}
										placeholder="Vārds, tālruņa numurs"
										maxLength={PLANNING_WHATSAPP_SITE_CONTACT_LIMIT}
										onChange={(event) =>
											setSiteContactDraft(event.target.value)
										}
									/>
								</div>
								{contactPreview ? (
									<p className="break-words text-sm">
										<strong>{PLANNING_WHATSAPP_SITE_CONTACT_LABEL}:</strong>{" "}
										{contactPreview}
									</p>
								) : null}
								<p className="whitespace-pre-wrap text-sm">
									{LIMENI_TASK_REPORTING_NOTE}
								</p>
								{messageTooLong ? (
									<p role="alert" className="text-xs text-destructive">
										Ziņa pārsniedz {PLANNING_WHATSAPP_MESSAGE_LIMIT} rakstzīmes.
									</p>
								) : null}
							</div>
						</div>
					</div>
				) : null}
				<DialogFooter className="shrink-0">
					<Button
						type="button"
						variant="outline"
						onClick={() => setOpen(false)}
					>
						Atcelt
					</Button>
					<Button type="button" disabled={sendDisabled} onClick={sendTask}>
						Nosūtīt
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
