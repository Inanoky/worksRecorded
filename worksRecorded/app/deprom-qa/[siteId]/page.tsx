import { LoginLink } from "@kinde-oss/kinde-auth-nextjs/components";
import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import { notFound } from "next/navigation";
import { PanelBoard } from "@/flows/deprom-qa/frontend";
import { readBoard } from "@/flows/deprom-qa/store";
export const metadata = {
	title: "Panel quality · WorksRecorded",
	robots: { index: false, follow: false },
};
export default async function PanelStatus({
	params,
}: {
	params: Promise<{ siteId: string }>;
}) {
	const { siteId } = await params;
	const user = await getKindeServerSession().getUser();
	if (!user?.id)
		return (
			<main className="mx-auto max-w-lg p-8">
				<h1 className="mb-4 text-2xl font-semibold">Panel quality</h1>
				<LoginLink
					postLoginRedirectURL={"/deprom-qa/" + encodeURIComponent(siteId)}
					className="inline-flex rounded-lg bg-emerald-800 px-4 py-2 text-white"
				>
					Sign in to WorksRecorded
				</LoginLink>
			</main>
		);
	const board = await readBoard(siteId, user.id);
	if (!board) notFound();
	return (
		<main className="min-h-screen bg-muted/30 py-4">
			<PanelBoard siteId={siteId} initial={board} />
		</main>
	);
}
