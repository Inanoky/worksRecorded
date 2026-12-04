"use client";

import { IconBrandWhatsapp } from "@tabler/icons-react";
import {
	ArrowRight,
	BarChart3,
	Calculator,
	Camera,
	CircleDollarSign,
	Lightbulb,
	type LucideIcon,
	Mic2,
	Play,
	ReceiptText,
	Telescope,
	TrendingUp,
	TriangleAlert,
	Zap,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import VideoPosterDashboard from "@/public/frontend/pages/Home/HeroLaptopDashboardDiagram.png";
import HowItWorksDiagram from "@/public/frontend/pages/Home/HowItWorksDiagram.png";
import { BudgetOutcomeSection } from "../BudgetOutcomeSection";
import { Logos } from "../Logos";
import { ConnectedFlowSection } from "./ConnectedFlowSection";
import { HeroProductMockup } from "./HeroProductMockup";
import "./LandingScrollPanels.css";
import { bindLandingPanelWheel } from "./landingPanelWheel";

const connectedFlowAnchor = "why-worksrecorded";

const workflowInputIcons = [
	Mic2,
	Camera,
	ReceiptText,
	TriangleAlert,
	TrendingUp,
];

const workflowOutputIcons = [
	BarChart3,
	CircleDollarSign,
	Lightbulb,
	Telescope,
	Calculator,
];

export default function LegacyLandingPage() {
	const t = useTranslations("LandingPageDesktop");
	const locale = useLocale();
	const heroTitle = t("heroTitle");
	const workflowInputs = t.raw("workflowDiagram.inputs") as string[];
	const workflowOutputs = t.raw("workflowDiagram.outputs") as string[];
	const [videoStarted, setVideoStarted] = useState(false);
	const panelsRef = useRef<HTMLElement>(null);
	const heroTitleAfterWhatsApp = heroTitle.replace(/^WhatsApp\s*/, "");
	const calendlyDemoUrl =
		"https://calendly.com/vjaceslavs-worksrecorded/30min?month=2026-05";
	const videoSrc =
		locale === "lv"
			? "https://www.youtube-nocookie.com/embed/i0vXRFjvogA?rel=0&modestbranding=1&playsinline=1"
			: "https://www.youtube-nocookie.com/embed/-CfwJd-hI4I?rel=0&modestbranding=1&playsinline=1";

	useEffect(() => {
		const panels = panelsRef.current;
		if (panels) return bindLandingPanelWheel(panels);
	}, []);

	return (
		<main
			ref={panelsRef}
			className="landing-panels relative overflow-clip border-b border-slate-200/80 bg-[radial-gradient(circle_at_10%_8%,rgba(8,122,73,0.12),transparent_18%),radial-gradient(circle_at_92%_32%,rgba(23,105,255,0.055),transparent_18%),radial-gradient(circle_at_8%_62%,rgba(8,122,73,0.08),transparent_17%),radial-gradient(circle_at_92%_86%,rgba(8,122,73,0.06),transparent_16%),linear-gradient(180deg,#f7f8f5_0%,#ffffff_48%,#f7f8f5_100%)] text-slate-950 dark:border-slate-800 dark:bg-none dark:bg-slate-950 dark:text-white"
		>
			<section className="relative overflow-hidden">
				<div className="relative mx-auto grid w-full max-w-[1440px] items-center gap-8 px-5 py-12 sm:px-8 sm:py-16 lg:min-h-[650px] lg:grid-cols-[0.9fr_1.1fr] lg:gap-14 lg:px-10 lg:pt-6 lg:pb-4 xl:gap-20 xl:px-14">
					<div className="relative z-10 mx-auto max-w-2xl text-center lg:mx-0 lg:text-left">
						<h1 className="text-balance text-4xl font-bold leading-[1.06] tracking-[-0.04em] text-slate-950 sm:text-5xl lg:text-[3.75rem] xl:text-[4.25rem] dark:text-white">
							<span className="inline-flex items-center gap-[0.16em] whitespace-nowrap">
								WhatsApp
								<IconBrandWhatsapp
									className="size-[0.86em] shrink-0 translate-y-[0.05em] text-[#087a49]"
									stroke={1.9}
									aria-hidden="true"
								/>
							</span>{" "}
							<span>{heroTitleAfterWhatsApp}</span>
						</h1>

						<p className="mx-auto mt-6 max-w-xl text-balance text-lg font-medium leading-8 text-slate-700 sm:text-xl lg:mx-0 dark:text-slate-200">
							{t("smallDescription")}
						</p>

						<p className="mx-auto mt-4 max-w-xl text-base leading-7 text-slate-600 sm:text-lg lg:mx-0 dark:text-slate-300">
							{t("heroDescription")}
						</p>

						<div className="mt-7 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
							<div className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-700 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-200">
								<span className="font-bold text-[#4285f4]">G</span>
								<span
									className="tracking-[0.08em] text-amber-400"
									aria-hidden="true"
								>
									★★★★★
								</span>
								<span className="font-medium">{t("heroRating")}</span>
							</div>

							<div className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-200">
								<Zap
									className="size-5 fill-[#087a49] text-[#087a49]"
									aria-hidden="true"
								/>
								{t("heroSetup")}
							</div>
						</div>

						<div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row lg:justify-start">
							<Link
								href={calendlyDemoUrl}
								target="_blank"
								rel="noopener noreferrer"
								data-landing-pressable
								className="inline-flex h-13 w-full items-center justify-center rounded-full bg-[#1769ff] px-8 text-base font-semibold text-white shadow-xl shadow-blue-500/20 transition hover:bg-[#0f5de8] sm:w-auto"
							>
								{t("bookDemo")}
								<ArrowRight className="ml-2 size-4" aria-hidden="true" />
							</Link>

							<Link
								href={`/${locale}/Landing/ContactForm`}
								data-landing-pressable
								className="inline-flex h-13 w-full items-center justify-center rounded-full border border-slate-200 bg-white px-8 text-base font-semibold text-slate-950 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 sm:w-auto"
							>
								{t("contactUs")}
							</Link>
						</div>
					</div>

					<div className="relative mx-auto min-h-[340px] w-full max-w-3xl sm:min-h-[470px] lg:min-h-[610px] lg:max-w-none">
						<div className="pointer-events-none absolute inset-x-[12%] bottom-[10%] h-[24%] rounded-full bg-emerald-900/10 blur-3xl dark:bg-emerald-400/10" />
						<HeroProductMockup locale={locale} />
					</div>
				</div>
				<Logos />
			</section>

			<ConnectedFlowSection id={connectedFlowAnchor} key={locale} />

			<section className="relative overflow-hidden py-8 lg:py-12">
				<div className="relative mx-auto w-full max-w-7xl px-4 lg:px-6">
					<div className="relative overflow-hidden rounded-[2rem] border border-white/80 bg-white/90 shadow-2xl shadow-slate-900/10 ring-1 ring-black/5 dark:border-slate-800 dark:bg-slate-900">
						<div className="pointer-events-none absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-tr from-emerald-200/50 via-white to-transparent blur-3xl dark:from-emerald-950/40 dark:via-slate-950" />

						<div className="relative aspect-video w-full bg-slate-950">
							{videoStarted ? (
								<iframe
									className="absolute inset-0 h-full w-full"
									src={`${videoSrc}&autoplay=1`}
									title={t("videoTitle")}
									allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
									allowFullScreen
									referrerPolicy="strict-origin-when-cross-origin"
								/>
							) : (
								<button
									type="button"
									onClick={() => setVideoStarted(true)}
									className="group absolute inset-0 grid w-full place-items-center overflow-hidden text-white"
									aria-label={t("videoTitle")}
								>
									<Image
										src={VideoPosterDashboard}
										alt=""
										fill
										placeholder="blur"
										className="object-cover object-top opacity-45 transition duration-500 group-hover:scale-[1.02] group-hover:opacity-55"
										sizes="(min-width: 1280px) 1280px, 100vw"
									/>
									<span className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(8,122,73,0.2),transparent_38%),linear-gradient(to_bottom,rgba(2,6,23,0.18),rgba(2,6,23,0.76))]" />
									<span className="relative flex flex-col items-center px-6 text-center">
										<span className="grid size-20 place-items-center rounded-full bg-[#087a49] shadow-2xl shadow-black/35 ring-8 ring-white/10 transition group-hover:scale-105 group-hover:bg-[#066a3f] sm:size-24">
											<Play
												className="ml-1 size-9 fill-current sm:size-11"
												aria-hidden="true"
											/>
										</span>
										<span className="mt-6 text-2xl font-bold tracking-[-0.03em] sm:text-4xl">
											{t("videoTitle")}
										</span>
									</span>
								</button>
							)}
						</div>
					</div>
				</div>
			</section>

			<BudgetOutcomeSection />

			<section className="relative overflow-hidden">
				<div className="relative mx-auto w-full max-w-[1440px] px-5 py-6 sm:px-8 lg:flex lg:h-[calc(100dvh_-_var(--landing-header-height,0px))] lg:max-h-[52rem] lg:min-h-min lg:flex-col lg:px-10 xl:px-14">
					<div className="max-w-3xl shrink-0">
						<h2 className="text-balance text-4xl font-bold leading-[1.06] tracking-[-0.04em] text-slate-950 sm:text-5xl lg:text-6xl dark:text-white">
							{t("workflowDiagram.titlePrefix")}{" "}
							<span className="text-[#087a49] dark:text-emerald-400">
								{t("workflowDiagram.titleHighlight")}
							</span>
						</h2>
						<p className="mt-3 max-w-2xl text-base leading-6 text-slate-600 sm:text-lg sm:leading-7 dark:text-slate-300">
							{t("workflowDiagram.description")}
						</p>
					</div>

					<div className="mt-6 overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xl shadow-slate-900/10 lg:mt-4 lg:flex lg:min-h-min lg:flex-1 lg:flex-col dark:border-slate-800 dark:bg-slate-900">
						<div className="relative aspect-[3.15] max-h-[30dvh] overflow-hidden bg-white lg:aspect-auto lg:max-h-none lg:min-h-32 lg:flex-1">
							<Image
								src={HowItWorksDiagram}
								alt={t("workflowDiagram.imageAlt")}
								fill
								className="object-cover object-top"
								sizes="(min-width: 1440px) 1328px, 92vw"
							/>
						</div>

						<div className="grid shrink-0 grid-cols-2 border-t border-slate-200/80">
							<div className="min-w-0 bg-white px-3 py-4 sm:px-6 lg:px-8">
								<WorkflowRail
									heading={t("workflowDiagram.inputHeading")}
									items={workflowInputs}
									icons={workflowInputIcons}
									tone="input"
								/>
							</div>

							<div className="relative min-w-0 border-l border-blue-200/70 bg-[#eef6ff] px-3 py-4 sm:px-6 lg:px-8">
								<span className="absolute top-0 left-0 grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#1769ff] text-white shadow-lg shadow-blue-500/20 lg:top-4 lg:size-10 lg:translate-y-0">
									<ArrowRight className="size-5" aria-hidden="true" />
								</span>
								<WorkflowRail
									heading={t("workflowDiagram.outputHeading")}
									items={workflowOutputs}
									icons={workflowOutputIcons}
									tone="output"
								/>
							</div>
						</div>
					</div>
				</div>
			</section>
		</main>
	);
}

function WorkflowRail({
	heading,
	items,
	icons,
	tone,
}: {
	heading: string;
	items: string[];
	icons: LucideIcon[];
	tone: "input" | "output";
}) {
	const isOutput = tone === "output";

	return (
		<div>
			<h3
				className={`text-sm leading-5 font-semibold tracking-[-0.02em] lg:text-lg lg:leading-7 ${isOutput ? "text-blue-900" : "text-[#087a49]"}`}
			>
				{heading}
			</h3>
			<ul className="mt-3 grid gap-2 lg:grid-cols-5 lg:gap-3">
				{items.map((item, index) => {
					const Icon = icons[index];

					return (
						<li
							key={item}
							className="flex min-w-0 items-start gap-2 lg:flex-col"
						>
							<span
								className={`grid size-5 shrink-0 place-items-center rounded-full lg:size-7 ${
									isOutput
										? "bg-blue-100 text-blue-700"
										: "bg-[#e5f5ed] text-[#087a49]"
								}`}
							>
								<Icon className="size-3.5" aria-hidden="true" />
							</span>
							<span className="min-w-0 text-sm leading-5 font-medium text-slate-800 [overflow-wrap:anywhere]">
								{item}
							</span>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
