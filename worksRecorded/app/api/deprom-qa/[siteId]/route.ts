import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import { readBoard } from "@/flows/deprom-qa/store";
export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ siteId: string }> },
) {
	const u = await getKindeServerSession().getUser();
	const board = u?.id ? await readBoard((await params).siteId, u.id) : null;
	return Response.json(board, {
		status: board ? 200 : 404,
		headers: { "Cache-Control": "private, no-store" },
	});
}
