"use client";

import { useSaveParticipant } from "@/lib/hooks/mutations";
import { useForm } from "@/lib/hooks/useForm";
import { participantForm } from "@/lib/validation";
import type { Participant } from "@/types";
import { Button } from "../ui/Button";
import { FormError, Input } from "../ui/Input";
import { Modal, ModalActions } from "../ui/Modal";
import { useToast } from "../ui/Toast";

export function ParticipantForm({ eventId, participant, onClose }: { eventId: string; participant?: Participant; onClose: () => void }) {
  const save = useSaveParticipant(eventId, participant?.id);
  const toast = useToast();
  const { errors, failure, pending, formProps } = useForm(participantForm, async (values) => {
    await save.mutateAsync(values);
    toast(participant ? "Participant saved" : `${values.name} added`);
    onClose();
  });
  return (
    <Modal title={participant ? "Edit participant" : "Add participant"} onClose={onClose} busy={pending}>
      <form {...formProps}>
        <div className="space-y-5">
          <Input label="Name" name="name" autoComplete="off" defaultValue={participant?.name} error={errors.name} />
          <Input label="Registration number" name="registrationNumber" autoComplete="off" defaultValue={participant?.registrationNumber} error={errors.registrationNumber} />
          <Input label="Email" name="email" type="email" autoComplete="off" defaultValue={participant?.email} error={errors.email} />
          <Input label="Phone" name="phone" type="tel" autoComplete="off" defaultValue={participant?.phone} error={errors.phone} />
          <Input label="College" name="college" autoComplete="off" defaultValue={participant?.college} error={errors.college} />
        </div>
        <FormError>{failure}</FormError>
        <ModalActions>
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" pending={pending && "Saving"}>{participant ? "Save changes" : "Add participant"}</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
