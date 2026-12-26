"use client";

import { useState } from "react";
import { isMock } from "@/lib/api";
import { useSaveStaff } from "@/lib/hooks/mutations";
import { useForm } from "@/lib/hooks/useForm";
import { newStaffForm, staffForm } from "@/lib/validation";
import type { OpsEvent, Role, StaffMember } from "@/types";
import { Button } from "../ui/Button";
import { FormError, Input } from "../ui/Input";
import { Modal, ModalActions } from "../ui/Modal";
import { Select } from "../ui/Select";
import { useToast } from "../ui/Toast";

export const roleOptions = [["STAFF", "Check-in staff"], ["ADMIN", "Admin"]] as const;

export function StaffForm({ member, events, onClose }: { member?: StaffMember; events: OpsEvent[]; onClose: () => void }) {
  const save = useSaveStaff(member?.id);
  const toast = useToast();
  const [role, setRole] = useState<Role>(member?.role ?? "STAFF");
  const [assigned, setAssigned] = useState(member?.assignedEventIds ?? []);
  const [announcing, setAnnouncing] = useState(member?.announcementEventIds ?? []);
  const { errors, failure, pending, formProps } = useForm(member || isMock ? staffForm : newStaffForm, async (values) => {
    await save.mutateAsync({ ...values, assignedEventIds: values.role === "ADMIN" ? [] : assigned, announcementEventIds: values.role === "ADMIN" ? [] : announcing.filter((id) => assigned.includes(id)) });
    toast(`${values.name} ${member ? "saved" : "added"}`);
    onClose();
  });
  return (
    <Modal title={member ? `Edit ${member.name}` : "Add staff member"} onClose={onClose} busy={pending}>
      <form {...formProps}>
        <div className="space-y-5">
          <Input label="Name" name="name" autoComplete="off" defaultValue={member?.name} error={errors.name} />
          <Input label="Email" name="email" type="email" autoComplete="off" defaultValue={member?.email} error={errors.email} hint="They sign in with this address." />
          {/* Demo accounts have no passwords. */}
          {!isMock && <Input label={member ? "New password (optional)" : "Password"} name="password" type="password" autoComplete="new-password" error={errors.password} hint={member ? "Leave empty to keep the one they have." : "8 characters or more. Tell them in person, not in a group chat."} />}
          <Select label="Role" name="role" value={role} onChange={(e) => setRole(e.target.value as Role)} options={roleOptions} hint={role === "ADMIN" ? "Can open and change everything, in every event." : "Can check people in and hand out goodies at the events below."} />
          {role === "STAFF" && (
            <fieldset>
              <legend className="mb-1.5 font-medium">Events</legend>
              {events.map(({ id, name }) => (
                <div key={id} className="flex flex-wrap items-center justify-between gap-x-6 border-b border-line last:border-0">
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" checked={assigned.includes(id)} onChange={(e) => setAssigned(e.target.checked ? [...assigned, id] : assigned.filter((other) => other !== id))} className="size-5 accent-obsidian" />
                  {name}
                </label>
                {assigned.includes(id) && (
                  <label className="flex min-h-11 items-center gap-2 text-sm text-muted">
                    <input type="checkbox" aria-label={`Can write announcements for ${name}`} checked={announcing.includes(id)} onChange={(e) => setAnnouncing(e.target.checked ? [...announcing, id] : announcing.filter((other) => other !== id))} className="size-4 accent-obsidian" />
                    Can write announcements
                  </label>
                )}
                </div>
              ))}
              {!events.length && <p className="text-muted">There are no events to assign yet.</p>}
            </fieldset>
          )}
        </div>
        <FormError>{failure}</FormError>
        <ModalActions>
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" pending={pending && "Saving"}>{member ? "Save changes" : "Add staff member"}</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
