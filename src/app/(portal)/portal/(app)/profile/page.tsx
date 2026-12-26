import type { Metadata } from "next";
import { ProfileScreen } from "@/components/portal/ProfilePage";

export const metadata: Metadata = { title: "Profile" };

export default function Page() {
  return <ProfileScreen />;
}
