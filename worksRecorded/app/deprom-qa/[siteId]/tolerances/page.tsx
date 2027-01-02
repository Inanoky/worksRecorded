import { LoginLink } from "@kinde-oss/kinde-auth-nextjs/components";
import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import { notFound } from "next/navigation";
import { stages } from "@/flows/deprom-qa/model";
import { readBoard } from "@/flows/deprom-qa/store";

export const metadata = {
	title: "Inspection tolerances · WorksRecorded",
	robots: { index: false, follow: false },
};

export default async function Tolerances({
	params,
	searchParams,
}: {
	params: Promise<{ siteId: string }>;
	searchParams: Promise<{ stage?: string; point?: string }>;
}) {
	const { siteId } = await params;
	const { stage, point } = await searchParams;
	const url = "/deprom-qa/" + encodeURIComponent(siteId);
	const selected = stages.find((_, i) => String(i) === stage);
	const check = selected?.checks.find((_, i) => String(i) === point);
	const query = selected && check ? "?stage=" + stage + "&point=" + point : "";
	const user = await getKindeServerSession().getUser();
	if (!user?.id)
		return (
			<main className="mx-auto max-w-lg p-8">
				<h1 className="mb-4 text-2xl font-semibold">Inspection tolerances</h1>
				<LoginLink
					className="inline-flex rounded-lg bg-emerald-800 px-4 py-2 text-white"
					postLoginRedirectURL={url + "/tolerances" + query}
				>
					Sign in to WorksRecorded
				</LoginLink>
			</main>
		);
	const board = await readBoard(siteId, user.id);
	if (!board) notFound();
	return (
		<main className="mx-auto max-w-2xl space-y-5 px-5 py-8">
			<a
				href={url}
				className="text-sm text-emerald-800 underline underline-offset-4"
			>
				{board.name}
			</a>
			<h1 className="text-2xl font-semibold">
				{check?.title ?? "Inspection tolerances"}
			</h1>
			<p>
				Use the current approved drawing and project specification for
				acceptance. If a limit is missing, confirm it with QA before marking
				Pass.
			</p>
			{check && <p>{check.instruction}</p>}
			<p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-950">
				The figures below are examples from the QC-1 reference card for a
				different project. They are not approved limits for this project.
			</p>
			{stages.map(
				(group) =>
					(!selected || !check || group === selected) && (
						<section key={group.title}>
							<h2 className="mb-2 font-semibold">{group.title}</h2>
							<dl className="divide-y rounded-xl border px-4">
								{group.checks.map(
									(item) =>
										(!check || item === check) && (
											<div className="py-3" key={item.title}>
												<dt className="font-medium">{item.title}</dt>
												<dd className="mt-1 text-sm">
													{item.example ??
														"Refer to the approved detail. No equivalent numerical limit is listed on the reference card."}
												</dd>
											</div>
										),
								)}
							</dl>
						</section>
					),
			)}
			<p className="text-sm">
				For a dimension, subtract the specified value from the measured value.
				For diagonals, enter S1 minus S2. Include the sign and record the
				location in the note.
			</p>
			{check && (
				<a
					href={url + "/tolerances"}
					className="block font-medium text-emerald-800 underline underline-offset-4"
				>
					All inspection points
				</a>
			)}
			<p className="text-sm text-muted-foreground">
				Return to WhatsApp to continue the inspection.
			</p>
		</main>
	);
}
