"use client";

import Link from "next/link";
import { useRef } from "react";
import { portalApi } from "@/lib/api/portal";
import { useMyEvents, usePortalAuth, useSend } from "@/lib/hooks/portal";
import { useForm } from "@/lib/hooks/useForm";
import { changePasswordForm, profileUpdate } from "@/lib/validations/portal";
import { Button } from "../ops/ui/Button";
import { Card, PageHeader } from "../ops/ui/Card";
import { FormError, Input } from "../ops/ui/Input";
import { Empty, Loaded } from "../ops/ui/States";
import { useToast } from "../ops/ui/Toast";
import { PaymentBadge, RegistrationBadge } from "./labels";
import { Facts } from "./parts";
import { useProfile } from "./PortalShell";

function Details() {
  const me = useProfile();
  const toast = useToast();
  const save = useSend(portalApi.updateMe);
  const { errors, failure, pending, formProps } = useForm(profileUpdate, async (values) => {
    await save.mutateAsync(values);
    toast("Phone number saved");
  });
  return (
    <Card title="Your details" note="From your registration. If something is wrong, ask the organisers to correct it.">
      <Facts items={[
        ["Name", me.name], ["Email", me.email], me.studentNumber !== "" && ["Student number", me.studentNumber],
        ["College", me.college || "Not recorded"], me.department !== "" && ["Department", me.department], me.year !== "" && ["Year", me.year],
      ]} />
      <form {...formProps} className="mt-6 border-t border-line pt-6">
        <Input label="Phone number" name="phone" type="tel" autoComplete="tel" defaultValue={me.phone} error={errors.phone} hint="The organisers call this number if they need you." className="max-w-sm" />
        <FormError>{failure}</FormError>
        <Button type="submit" className="mt-5" pending={pending && "Saving"}>Save phone number</Button>
      </form>
    </Card>
  );
}

function Password() {
  const me = useProfile();
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  const { changePassword } = usePortalAuth();
  const { errors, failure, pending, formProps } = useForm(changePasswordForm, async ({ currentPassword, password }) => {
    await changePassword(me.email, currentPassword, password);
    form.current?.reset();
    toast("Password changed");
  });
  return (
    <Card title="Password">
      <form {...formProps} ref={form} className="space-y-5">
        <Input label="Current password" name="currentPassword" type="password" autoComplete="current-password" error={errors.currentPassword} />
        <Input label="New password" name="password" type="password" autoComplete="new-password" error={errors.password} hint="8 characters or more, with a letter and a number" />
        <Input label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" error={errors.confirmPassword} />
        <FormError>{failure}</FormError>
        <Button type="submit" variant="secondary" pending={pending && "Changing"}>Change password</Button>
      </form>
    </Card>
  );
}

export function ProfileScreen() {
  const events = useMyEvents();
  const { signOut } = usePortalAuth();
  return (
    <>
      <PageHeader title="Profile"><Button variant="secondary" onClick={() => void signOut()}>Log out</Button></PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Details />
        <Password />
        <Card title="Your registrations" className="lg:col-span-2">
          <Loaded query={events} rows={3}>
            {(list) => list.length ? (
              <ul className="-my-3">
                {list.map(({ event, registration, receipt }) => (
                  <li key={registration.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3.5 last:border-0">
                    <div><Link href={`/portal/my-events/${event.id}`} className="link font-medium">{event.name}</Link><p className="text-sm text-muted">{["Registration number " + registration.registrationNumber, registration.registrationData.teamName && `Team ${registration.registrationData.teamName}`].filter(Boolean).join(" · ")}</p></div>
                    <div className="flex flex-wrap gap-2"><RegistrationBadge status={registration.registrationStatus} />{registration.registrationStatus !== "CANCELLED" && <PaymentBadge registration={registration} hasReceipt={Boolean(receipt)} />}</div>
                  </li>
                ))}
              </ul>
            ) : <Empty className="m-0" title="No registrations yet." />}
          </Loaded>
        </Card>
      </div>
    </>
  );
}
