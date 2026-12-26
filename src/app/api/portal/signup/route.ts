import { signUp } from "@/lib/services/signup-service";
import { bodyOf, created, route } from "@/lib/utils/api-response";
import { signupInput } from "@/lib/validations/portal";

/** Open to everyone. Supabase limits how often it can be used from one address. */
export const POST = route(async (request) => {
  const input = await bodyOf(request, signupInput);
  const result = await signUp(input, request.headers.get("origin") ?? request.nextUrl.origin);
  return created(result, result.confirmEmail ? "Account created. Open the link in the email we sent you." : "Account created.");
});
