"use client";

import { useState } from "react";
import { useSaveStaff } from "@/lib/hooks/mutations";
import { useForm } from "@/lib/hooks/useForm";
import { staffForm } from "@/lib/validation";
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
  const { errors, failure, pending, formProps } = useForm(staffForm, async (values) => {
    await save.mutateAsync({ ...values, assignedEventIds: values.role === "ADMIN" ? [] : assigned });
    toast(`${values.name} ${member ? "saved" : "added"}`);
    onClose();
  });
  return (
    <Modal title={member ? `Edit ${member.name}` : "Add staff member"} onClose={onClose} busy={pending}>
      <form {...formProps}>
        <div className="space-y-5">
          <Input label="Name" name="name" autoComplete="off" defaultValue={member?.name} error={errors.name} />
          <Input label="Email" name="email" type="email" autoComplete="off" defaultValue={member?.email} error={errors.email} hint="They sign in with this address." />
          <Select label="Role" name="role" value={role} onChange={(e) => setRole(e.target.value as Role)} options={roleOptions} hint={role === "ADMIN" ? "Can open and change everything, in every event." : "Can check people in and hand out goodies at the events below."} />
          {role === "STAFF" && (
            <fieldset>
              <legend className="mb-1.5 font-medium">Events</legend>
              {events.map(({ id, name }) => (
                <label key={id} className="flex min-h-11 items-center gap-3 border-b border-line last:border-0">
                  <input type="checkbox" checked={assigned.includes(id)} onChange={(e) => setAssigned(e.target.checked ? [...assigned, id] : assigned.filter((other) => other !== id))} className="size-5 accent-obsidian" />
                  {name}
                </label>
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
