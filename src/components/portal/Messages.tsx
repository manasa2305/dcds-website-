"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { portalApi } from "@/lib/api/portal";
import { useAnnouncement, useAnnouncements, useNotifications, useSend } from "@/lib/hooks/portal";
import { cx } from "@/lib/utils/cx";
import { formatDateTime } from "@/lib/utils/format";
import { categories, type Notification } from "@/types/portal";
import { Badge } from "../ops/ui/Badge";
import { Button, ButtonLink } from "../ops/ui/Button";
import { Card, PageHeader } from "../ops/ui/Card";
import { SearchInput } from "../ops/ui/Input";
import { Select } from "../ops/ui/Select";
import { Empty, Loaded } from "../ops/ui/States";
import { options, PriorityBadge, words } from "./labels";
import { AnnouncementRow, Prose } from "./parts";
import { WithSticker } from "./Stickers";

export function AnnouncementsScreen() {
  const query = useAnnouncements();
  const [search, setSearch] = useState("");
  const [event, setEvent] = useState("");
  const [category, setCategory] = useState("");
  const [unread, setUnread] = useState(false);
  const events = new Map((query.data ?? []).flatMap((a) => (a.eventId && a.eventName ? [[a.eventId, a.eventName] as const] : [])));
  const shown = query.data?.filter((a) => (!event || a.eventId === event) && (!category || a.category === category) && (!unread || !a.isRead) && `${a.title} ${a.content}`.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <>
      <PageHeader title="Announcements" lead="From the organisers of your events." />
      <Card flush>
        <div className="flex flex-wrap items-end gap-4 border-b border-line px-6 pt-3 pb-5">
          <SearchInput label="Search announcements" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-64" />
          <Select label="Event" value={event} onChange={(e) => setEvent(e.target.value)} options={[["", "All events"], ...events]} className="min-w-40 max-sm:flex-1" />
          <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)} options={[["", "All categories"], ...options(categories)]} className="min-w-40 max-sm:flex-1" />
          <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" checked={unread} onChange={(e) => setUnread(e.target.checked)} className="size-5 accent-obsidian" />Unread only</label>
        </div>
        <Loaded query={query}>
          {(all) => shown?.length ? <ul>{shown.map((a) => <AnnouncementRow key={a.id} announcement={a} />)}</ul> : <Empty title={all.length ? "No announcements match." : "Nothing has been announced yet."} />}
        </Loaded>
      </Card>
    </>
  );
}

export function AnnouncementScreen({ id }: { id: string }) {
  const query = useAnnouncement(id);
  const { mutate, isIdle } = useSend(() => portalApi.readAnnouncement(id));
  const unread = query.data?.isRead === false;
  useEffect(() => {
    if (unread && isIdle) mutate(undefined);
  }, [unread, isIdle, mutate]);
  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-5"><Link href="/portal/announcements" className="link text-sm">All announcements</Link></p>
      <Loaded query={query}>
        {(a) => (
          <article className="rounded-card bg-white p-6 sm:p-9">
            <div className="flex flex-wrap gap-2"><Badge>{words(a.category)}</Badge><PriorityBadge priority={a.priority} /></div>
            <h1 className="display mt-4 text-[clamp(1.9rem,4vw,3.1rem)] [overflow-wrap:anywhere]">{a.title}</h1>
            <p className="mt-3 text-muted">{a.eventName ?? "All events"} · <time dateTime={a.publishedAt}>{formatDateTime(a.publishedAt)}</time></p>
            <Prose className="mt-7 text-[1.05rem]">{a.content}</Prose>
            {a.eventId && <ButtonLink variant="secondary" href={`/portal/events/${a.eventId}`} className="mt-8">See the event</ButtonLink>}
          </article>
        )}
      </Loaded>
    </div>
  );
}

const kinds: Record<Notification["type"], string> = {
  ANNOUNCEMENT: "Announcement", CTF_UPDATE: "CTF update", SCHEDULE: "Schedule", PAYMENT: "Payment", REGISTRATION: "Registration", EVENT_STATUS: "Event", REMINDER: "Reminder", SUPPORT: "Support",
};

export function NotificationRow({ n, onRead }: { n: Notification; onRead: () => void }) {
  const body = (
    <>
      <span className="flex items-center gap-3">{!n.isRead && <span className="size-2.5 shrink-0 rounded-full bg-obsidian"><span className="sr-only">Unread</span></span>}<span className={n.isRead ? "font-medium" : "font-semibold"}>{n.title}</span></span>
      <span className="mt-0.5 block max-w-[80ch] [overflow-wrap:anywhere]">{n.message}</span>
      <span className="mt-1 block text-sm text-muted">{[kinds[n.type], formatDateTime(n.createdAt), n.eventName].filter(Boolean).join(" · ")}</span>
    </>
  );
  const look = cx("block w-full px-6 py-4 text-left transition-colors hover:bg-studio");
  const read = () => { if (!n.isRead) onRead(); };
  return (
    <li className="border-b border-line last:border-0">
      {n.relatedUrl?.startsWith("/portal/") ? <Link href={n.relatedUrl} onClick={read} className={look}>{body}</Link> : <button type="button" onClick={read} className={look}>{body}</button>}
    </li>
  );
}

export function NotificationsScreen() {
  const query = useNotifications();
  const read = useSend((id: string) => portalApi.readNotification(id));
  const all = useSend(() => portalApi.readAllNotifications());
  const [show, setShow] = useState("");
  return (
    <>
      <PageHeader title="Notifications" lead={query.data ? (query.data.unread ? `${query.data.unread} unread` : "You're up to date.") : undefined}>
        {Boolean(query.data?.unread) && <Button variant="secondary" pending={all.isPending && "Saving"} onClick={() => all.mutate(undefined)}>Mark all as read</Button>}
      </PageHeader>
      <Card flush className="[&>div]:pt-0!">
        <Loaded query={query}>
          {({ notifications }) => {
            const shown = notifications.filter((n) => !show || (show === "unread" ? !n.isRead : n.type === show));
            // Only kinds there are, so no choice leads to an empty list.
            const present = (Object.keys(kinds) as Notification["type"][]).filter((kind) => notifications.some((n) => n.type === kind));
            if (!notifications.length) return <div className="p-6"><WithSticker name="source"><Empty className="m-0" title="Nothing here yet.">News about your registrations, payments and events appears here.</Empty></WithSticker></div>;
            return (
              <>
                <div className="border-b border-line px-6 pt-5 pb-5"><Select label="Show" value={show} onChange={(e) => setShow(e.target.value)} options={[["", "All notifications"], ["unread", "Unread"], ...present.map((kind) => [kind, kinds[kind]] as const)]} className="max-w-64" /></div>
                {shown.length ? <ul>{shown.map((n) => <NotificationRow key={n.id} n={n} onRead={() => read.mutate(n.id)} />)}</ul> : <Empty title="No unread notifications." />}
              </>
            );
          }}
        </Loaded>
      </Card>
    </>
  );
}
