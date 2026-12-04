"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

type BudgetFlow = {
	problem: string;
	solution: string;
	outcome: string;
};

export function BudgetOutcomeSection() {
	const t = useTranslations("LandingPageDesktop.budgetSection");
	const headingId = useId();
	const flows = t.raw("flows") as BudgetFlow[];

	return (
		<section className="relative bg-transparent" aria-labelledby={headingId}>
			<div className="mx-auto w-full max-w-[1440px] px-5 py-12 sm:px-8 lg:px-10 lg:py-16 xl:px-14">
				<h2
					id={headingId}
					className="text-balance text-4xl font-bold leading-[1.06] tracking-[-0.04em] text-slate-950 sm:text-5xl lg:text-6xl dark:text-white"
				>
					{t("titlePrefix")} {t("titleHighlight")}
				</h2>

				<table
					aria-labelledby={headingId}
					className="mt-8 block w-full table-fixed border-collapse text-left sm:mt-12 sm:table"
				>
					<thead className="sr-only text-sm text-slate-500 sm:not-sr-only sm:table-header-group dark:text-slate-400">
						<tr>
							<th scope="col" className="pr-8 pb-3 font-medium">
								{t("problemLabel")}
							</th>
							<th scope="col" className="pr-8 pb-3 font-medium">
								{t("solutionLabel")}
							</th>
							<th scope="col" className="pb-3 font-medium">
								{t("impactLabel")}
							</th>
						</tr>
					</thead>

					<tbody className="block border-y border-slate-200 sm:table-row-group dark:border-slate-700">
						{flows.map((flow) => {
							const [before, percentage, ...after] = flow.outcome.split(
								/(\d+(?:[.,]\d+)?\s*%)/,
							);

							return (
								<tr
									key={flow.problem}
									className="grid gap-1 border-slate-200 py-5 align-baseline text-base leading-6 text-slate-700 not-last:border-b sm:table-row sm:py-0 sm:text-lg sm:leading-7 dark:border-slate-700 dark:text-slate-300"
								>
									<th
										scope="row"
										className="font-semibold text-slate-950 sm:py-6 sm:pr-8 dark:text-white"
									>
										{flow.problem}
									</th>
									<td className="sm:py-6 sm:pr-8">{flow.solution}</td>
									<td className="sm:py-6">
										{before}
										{percentage && (
											<span className="font-semibold text-[#087a49] dark:text-emerald-400">
												{percentage}
											</span>
										)}
										{after.join("")}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</section>
	);
}
