import { type NextRequest, NextResponse } from "next/server";
import {
  canAccessLocalSbStommeProject,
  canOpenLocalDiaryPreview,
  localSbStommePreviewCookie,
  localSbStommePreviewCookieValue,
} from "@/flows/sbstomme-construction/local-preview";
import { requireUser } from "@/lib/utils/requireUser";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ siteId: string }> },
) {
  if (!canOpenLocalDiaryPreview(request.headers.get("host"))) {
    return new NextResponse(null, { status: 404 });
  }
  const { siteId } = await params;
  const user = await requireUser();
  if (!(await canAccessLocalSbStommeProject(siteId, user.id))) {
    return new NextResponse(null, { status: 404 });
  }

  const projectPath = `/dashboard/sites/${encodeURIComponent(siteId)}`;
  const stopping = request.nextUrl.searchParams.get("stop") === "1";
  const response = NextResponse.redirect(
    new URL(`${projectPath}/dashboard`, request.url),
  );
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(
    localSbStommePreviewCookie,
    stopping ? "" : localSbStommePreviewCookieValue(siteId, user.id),
    {
      httpOnly: true,
      sameSite: "lax",
      path: projectPath,
      ...(stopping ? { maxAge: 0 } : {}),
    },
  );
  return response;
}
