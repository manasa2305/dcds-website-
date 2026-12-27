"use client";

import { useState } from "react";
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
  const [first, setFirst] = useState(event?.date ?? "");
  const [last, setLast] = useState(event?.endDate ?? "");
  const several = last > first;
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
          <Input className="sm:col-span-3" label="First day" type="date" name="date" value={first} onChange={(e) => setFirst(e.target.value)} error={errors.date} />
          <Input className="sm:col-span-3" label="Last day (optional)" type="date" name="endDate" value={last} min={first || undefined} onChange={(e) => setLast(e.target.value)} error={errors.endDate} hint="Leave empty if it takes one day." />
          <Input className="sm:col-span-2" label={several ? "Starts each day" : "Starts"} type="time" name="startTime" defaultValue={event?.startTime} error={errors.startTime} />
          <Input className="sm:col-span-2" label={several ? "Ends each day" : "Ends"} type="time" name="endTime" defaultValue={event?.endTime} error={errors.endTime} />
          {several && <Input className="sm:col-span-2" label="Evening from" type="time" name="eveningFrom" defaultValue={event?.eveningFrom ?? "14:00"} error={errors.eveningFrom} />}
          {several && <p className="text-sm text-muted sm:col-span-6">Attendance is taken twice a day: once in the morning, and again from the evening time.</p>}
          <Input className="sm:col-span-6" label="Venue" name="venue" defaultValue={event?.venue} error={errors.venue} />
          <Input className="sm:col-span-3" label="Registration capacity" name="capacity" inputMode="numeric" defaultValue={event?.capacity} error={errors.capacity} />
          <Select className="sm:col-span-3" label="Status" name="status" defaultValue={!event || event.autoStatus ? "AUTO" : event.status} options={statusOptions} error={errors.status} hint="Automatic opens the event at its start and closes it at its end. Anything else stays until you change it." />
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
