import { LoginLink } from "@kinde-oss/kinde-auth-nextjs/components";
import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import { MoveForm } from "@/flows/sbstomme-construction/tool-inventory/move/MoveForm";
import { readMoveInventory } from "@/flows/sbstomme-construction/tool-inventory/move/move-data";
import { prisma } from "@/lib/utils/db";
import "@/flows/sbstomme-construction/tool-inventory/move/move.css";

export const metadata = {
	title: "Pārvietot instrumentus | SB STOMME",
	robots: { index: false, follow: false },
};

export default async function MovePage() {
	const user = await getKindeServerSession().getUser();
	const inventory = user?.id
		? await prisma.$transaction((db) => readMoveInventory(db, user.id), {
				isolationLevel: "RepeatableRead",
				timeout: 15000,
			})
		: null;
	if (!inventory)
		return (
			<main className="sb-move sb-move-gate" lang="lv">
				<img src="/sb-stomme-logo.png" width="72" height="61" alt="SB STOMME" />
				<h1>Pārvietot instrumentus</h1>
				{user?.id ? (
					<p>
						Nepieciešama vadītāja piekļuve SB STOMME projektam. Lai izvēlētos
						projektu, WhatsApp sarakstē nosūtiet “Projekts”.
					</p>
				) : (
					<LoginLink
						className="sb-move-primary"
						postLoginRedirectURL="/sb-stomme/instrumenti/parvietot"
					>
						Pieslēgties
					</LoginLink>
				)}
			</main>
		);
	return <MoveForm inventory={inventory} />;
}
