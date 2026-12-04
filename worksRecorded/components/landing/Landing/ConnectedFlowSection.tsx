"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";
import { mountFlowDiagram } from "./flow-motion.mjs";
import "./ConnectedFlowSection.css";

export function ConnectedFlowSection({ id }: { id: string }) {
	const t = useTranslations("LandingPageDesktop.connectedFlow");
	const headingId = useId();
	const descriptionId = useId();
	const diagramRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const diagram = diagramRef.current;
		if (!diagram) return;
		return mountFlowDiagram(diagram).destroy;
	}, []);

	return (
		<section
			className="wr-connected"
			id={id}
			aria-labelledby={headingId}
			aria-describedby={descriptionId}
		>
			<div className="wr-section-inner">
				<div className="wr-intro">
					<h2 className="wr-heading-2" id={headingId}>
						{`${t("headingLead")} ${t("headingEnd")}`}
					</h2>
					<p className="wr-body-3 wr-description">{t("description")}</p>
					<a
						className="wr-button-md wr-booking"
						href="https://calendly.com/vjaceslavs-worksrecorded/30min"
						target="_blank"
						rel="noopener noreferrer"
					>
						{t("booking")}
					</a>
				</div>
				<p id={descriptionId} className="sr-only">
					{t("diagram")}
				</p>
				<div className="wr-diagram" ref={diagramRef}>
					<svg className="wr-wires" aria-hidden="true">
						<g className="wr-wire-lines" />
						<g className="wr-particles" />
					</svg>

					<div className="wr-sources">
						<ul className="wr-source-list">
							<li className="wr-source">
								<span className="wr-source-icon wr-source-icon-brand">
									<Image
										unoptimized
										src="/connected-flow/whatsapp.svg"
										alt=""
										width={24}
										height={24}
									/>
								</span>
								<span className="wr-title-4">{t("source0")}</span>
							</li>
						</ul>
					</div>

					<div className="wr-hub">
						<Image
							unoptimized
							className="wr-hub-logo"
							src="/connected-flow/worksrecorded-mark.png"
							alt=""
							width={56}
							height={56}
						/>
						<p className="wr-hub-brand">
							Works<span>Recorded</span>
						</p>
						<p className="wr-title-4 wr-hub-line">{t("tagline")}</p>
					</div>

					<div className="wr-results">
						<ul className="wr-output-list">
							<li className="wr-output" data-output="0">
								<span className="wr-output-icon wr-output-icon-brand">
									<Image
										unoptimized
										src="/connected-flow/bis-logo.svg"
										width={56}
										height={28}
										alt="BIS"
									/>
								</span>
								<span className="wr-title-4">{t("output0")}</span>
							</li>
							<li className="wr-output" data-output="1">
								<span className="wr-output-icon wr-output-icon-exports">
									<Image
										unoptimized
										src="/connected-flow/excel.svg"
										width={56}
										height={28}
										alt="Excel"
									/>
									<Image
										unoptimized
										src="/connected-flow/pdf.svg"
										width={24}
										height={24}
										alt="PDF"
									/>
								</span>
								<span className="wr-title-4">{t("output1")}</span>
							</li>
							<li className="wr-output" data-output="2">
								<span className="wr-output-icon wr-output-icon-agency wr-output-icon-eds">
									<AgencyLogo
										light="vid-logo-stacked-black.png"
										dark="vid-logo-stacked-white.png"
										alt="VID EDS"
										width={421}
										height={258}
									/>
								</span>
								<span className="wr-title-4">{t("output2")}</span>
							</li>
							<li className="wr-output" data-output="3">
								<span className="wr-output-icon wr-output-icon-functional">
									<Image
										unoptimized
										src="/connected-flow/calculator.svg"
										width={40}
										height={40}
										alt=""
									/>
								</span>
								<span className="wr-title-4">{t("output3")}</span>
							</li>
							<li className="wr-output" data-output="4">
								<span className="wr-output-icon wr-output-icon-functional">
									<Image
										unoptimized
										src="/connected-flow/clock.svg"
										width={40}
										height={40}
										alt=""
									/>
								</span>
								<span className="wr-title-4">{t("output4")}</span>
							</li>
							<li className="wr-output" data-output="5">
								<span className="wr-output-icon wr-output-icon-functional">
									<Image
										unoptimized
										src="/connected-flow/chart-line-up.svg"
										width={40}
										height={40}
										alt=""
									/>
								</span>
								<span className="wr-title-4">{t("output5")}</span>
							</li>
							<li className="wr-output" data-output="6">
								<span className="wr-output-icon wr-output-icon-agency wr-output-icon-edlus">
									<AgencyLogo
										light="bvkb-logo-stacked-black.png"
										dark="bvkb-logo-official-white.png"
										alt="Būvniecības valsts kontroles birojs (BVKB)"
										width={276}
										height={284}
									/>
								</span>
								<span className="wr-title-4">{t("output6")}</span>
							</li>
							<li className="wr-output wr-output-accounting" data-output="7">
								<ul
									className="wr-accounting-brands"
									aria-label="Jumis, Horizon, MONEO and Zalktis"
								>
									<li>
										<Image
											unoptimized
											src="/connected-flow/jumis-logo.svg"
											width={52}
											height={22}
											alt="Jumis by Visma"
										/>
									</li>
									<li>
										<Image
											unoptimized
											src="/connected-flow/horizon-logo.svg"
											width={52}
											height={22}
											alt="Horizon"
										/>
									</li>
									<li>
										<Image
											unoptimized
											src="/connected-flow/moneo-logo.png"
											width={52}
											height={22}
											alt="MONEO"
										/>
									</li>
									<li>
										<Image
											unoptimized
											src="/connected-flow/zalktis-logo.png"
											width={52}
											height={22}
											alt="Zalktis"
										/>
									</li>
								</ul>
								<span className="wr-title-4 wr-accounting-label">
									{t("output7")}
								</span>
							</li>
						</ul>
					</div>
				</div>
			</div>
		</section>
	);
}

function AgencyLogo({
	light,
	dark,
	alt,
	width,
	height,
}: {
	light: string;
	dark: string;
	alt: string;
	width: number;
	height: number;
}) {
	return (
		<>
			<Image
				unoptimized
				className="wr-light-logo"
				src={`/connected-flow/${light}`}
				alt={alt}
				width={width}
				height={height}
			/>
			<Image
				unoptimized
				className="wr-dark-logo"
				src={`/connected-flow/${dark}`}
				alt={alt}
				width={width}
				height={height}
			/>
		</>
	);
}
