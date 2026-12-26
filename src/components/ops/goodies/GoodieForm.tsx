"use client";

import { useAddStock, useCreateGoodie, useUpdateGoodie } from "@/lib/hooks/mutations";
import { useForm } from "@/lib/hooks/useForm";
import { plural } from "@/lib/utils/format";
import { goodieForm, goodieUpdateForm, stockForm } from "@/lib/validation";
import type { Goodie } from "@/types";
import { Button } from "../ui/Button";
import { FormError, Input } from "../ui/Input";
import { Modal, ModalActions } from "../ui/Modal";
import { useToast } from "../ui/Toast";

type FormState = Pick<ReturnType<typeof useForm>, "errors" | "failure" | "pending" | "formProps">;

function Fields({ goodie: g, form: { errors, failure, pending, formProps }, onClose }: { goodie?: Goodie; form: FormState; onClose: () => void }) {
  return (
    <Modal title={g ? `Edit ${g.name}` : "Add goodie"} onClose={onClose} busy={pending}>
      <form {...formProps}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Input className="sm:col-span-2" label="Name" name="name" defaultValue={g?.name} error={errors.name} placeholder="T-shirt, notebook, goodie kit" />
          <Input className="sm:col-span-2" label="Description (optional)" name="description" defaultValue={g?.description} error={errors.description} />
          {!g && <Input label="Initial stock" name="initialStock" inputMode="numeric" error={errors.initialStock} />}
          <Input label="Limit per participant" name="maxPerParticipant" inputMode="numeric" defaultValue={g?.maxPerParticipant ?? 1} error={errors.maxPerParticipant} />
          <Input label="Warn when this many are left" name="lowStockAt" inputMode="numeric" defaultValue={g?.lowStockAt ?? 10} error={errors.lowStockAt} />
          <label className="flex min-h-11 items-center gap-3 sm:col-span-2">
            <input type="checkbox" name="staffCanIssue" defaultChecked={g?.staffCanIssue ?? true} className="size-5 accent-obsidian" />
            Check-in staff can hand this out
          </label>
        </div>
        <FormError>{failure}</FormError>
        <ModalActions>
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" pending={pending && "Saving"}>{g ? "Save changes" : "Add goodie"}</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

export function AddGoodie({ eventId, onClose }: { eventId: string; onClose: () => void }) {
  const create = useCreateGoodie(eventId);
  const toast = useToast();
  const form = useForm(goodieForm, async (values) => {
    await create.mutateAsync(values);
    toast(`${values.name} added`);
    onClose();
  });
  return <Fields form={form} onClose={onClose} />;
}

export function EditGoodie({ goodie, onClose }: { goodie: Goodie; onClose: () => void }) {
  const update = useUpdateGoodie(goodie.eventId, goodie.id);
  const toast = useToast();
  const form = useForm(goodieUpdateForm, async (values) => {
    await update.mutateAsync(values);
    toast(`${values.name} saved`);
    onClose();
  });
  return <Fields goodie={goodie} form={form} onClose={onClose} />;
}

export function AddStock({ goodie, onClose }: { goodie: Goodie; onClose: () => void }) {
  const add = useAddStock(goodie.eventId, goodie.id);
  const toast = useToast();
  const { errors, failure, pending, formProps } = useForm(stockForm, async ({ quantity }) => {
    await add.mutateAsync(quantity);
    toast(`${quantity} added to ${goodie.name}`);
    onClose();
  });
  return (
    <Modal title={`Add stock to ${goodie.name}`} onClose={onClose} busy={pending}>
      <form {...formProps}>
        <p className="mb-5">{plural(goodie.remaining, "item")} remaining.</p>
        <Input label="How many have arrived" name="quantity" inputMode="numeric" error={errors.quantity} autoFocus />
        <FormError>{failure}</FormError>
        <ModalActions>
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" pending={pending && "Adding"}>Add stock</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
