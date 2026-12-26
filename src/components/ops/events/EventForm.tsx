"use client";

import { useSaveEvent } from "@/lib/hooks/mutations";
import { useForm } from "@/lib/hooks/useForm";
import { eventForm } from "@/lib/validation";
import type { OpsEvent } from "@/types";
import { Button } from "../ui/Button";
import { FormError, Input, Textarea } from "../ui/Input";
import { Modal, ModalActions } from "../ui/Modal";
import { Select } from "../ui/Select";
import { useToast } from "../ui/Toast";
import { statusOptions } from "./EventStatusBadge";

/** Creates an event, or changes the one given. */
export function EventForm({ event, onClose }: { event?: OpsEvent; onClose: () => void }) {
  const save = useSaveEvent(event?.id);
  const toast = useToast();
  const { errors, failure, pending, formProps } = useForm(eventForm, async (values) => {
    await save.mutateAsync(values);
    toast(event ? "Event saved" : `${values.name} created`);
    onClose();
  });
  return (
    <Modal title={event ? "Edit event" : "Create event"} onClose={onClose} busy={pending} wide>
      <form {...formProps}>
        <div className="grid gap-5 sm:grid-cols-6">
          <Input className="sm:col-span-6" label="Name" name="name" defaultValue={event?.name} error={errors.name} />
          <Textarea className="sm:col-span-6" label="Description (optional)" name="description" defaultValue={event?.description} error={errors.description} />
          <Input className="sm:col-span-2" label="Date" type="date" name="date" defaultValue={event?.date} error={errors.date} />
          <Input className="sm:col-span-2" label="Starts" type="time" name="startTime" defaultValue={event?.startTime} error={errors.startTime} />
          <Input className="sm:col-span-2" label="Ends" type="time" name="endTime" defaultValue={event?.endTime} error={errors.endTime} />
          <Input className="sm:col-span-6" label="Venue" name="venue" defaultValue={event?.venue} error={errors.venue} />
          <Input className="sm:col-span-3" label="Registration capacity" name="capacity" inputMode="numeric" defaultValue={event?.capacity} error={errors.capacity} />
          <Select className="sm:col-span-3" label="Status" name="status" defaultValue={event?.status ?? "DRAFT"} options={statusOptions} error={errors.status} />
        </div>
        <FormError>{failure}</FormError>
        <ModalActions>
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" pending={pending && "Saving"}>{event ? "Save changes" : "Create event"}</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
