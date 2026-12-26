import { NextResponse, type NextRequest } from "next/server";
import { isMock } from "@/lib/api/config";
import { updateSession } from "@/lib/supabase/middleware";

/** Next.js 16's name for middleware. Demo mode has no real sessions, so it is left alone. */
export const proxy = (request: NextRequest) => (isMock ? NextResponse.next() : updateSession(request));

export const config = { matcher: ["/ops/:path*", "/portal/:path*"] };
