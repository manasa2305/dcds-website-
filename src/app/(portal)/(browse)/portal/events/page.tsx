import { redirect } from "next/navigation";

/** The list of events is the front page. */
export default function Page(): never {
  redirect("/");
}
