import { requireParticipant } from "@/lib/auth/require-participant";
import { fileUrl } from "@/lib/services/support-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

/** An address for the file that works for a minute, for whoever can see its ticket. */
export const GET = route<{ attachmentId: string }>(async (request, params) => ok(await fileUrl((await requireParticipant(request)).db, idOf(params.attachmentId, "file"))));
