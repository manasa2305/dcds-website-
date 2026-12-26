import type { Metadata } from "next";
import { AnnouncementScreen } from "@/components/portal/Messages";

export const metadata: Metadata = { title: "Announcement" };

export default async function Page({ params }: PageProps<"/portal/announcements/[announcementId]">) {
  const { announcementId } = await params;
  return <AnnouncementScreen key={announcementId} id={decodeURIComponent(announcementId)} />;
}
