import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

import { LOGIN_HREF, PUBLIC_ADMIN_PATHS } from "@/lib/rules/admin-nav";

/**
 * Vérification OPTIMISTE : sans cookie de session, on renvoie vers la connexion avant tout rendu.
 * Ce n'est pas une autorisation : la session et les droits sont revérifiés côté serveur
 * dans le layout et dans chaque page (voir src/lib/staff-session.ts).
 */
export function proxy(request: NextRequest) {
  if (PUBLIC_ADMIN_PATHS.includes(request.nextUrl.pathname)) return NextResponse.next();
  if (!getSessionCookie(request)) return NextResponse.redirect(new URL(LOGIN_HREF, request.url));
  return NextResponse.next();
}

export const config = { matcher: ["/admin/:path*"] };
