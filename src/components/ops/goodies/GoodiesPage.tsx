"use client";

import { Download, Plus, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { exportInventory } from "@/lib/csv/export";
import { useGoodies } from "@/lib/hooks/queries";
import type { Goodie, OpsEvent } from "@/types";
import { StatStrip } from "../dashboard/StatCard";
import { Button } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { Loaded } from "../ui/States";
import { AddGoodie, AddStock, EditGoodie } from "./GoodieForm";
import { InventoryTable } from "./InventoryTable";
import { isLow } from "./StockIndicator";

export function GoodiesPage({ event }: { event: OpsEvent }) {
  const goodies = useGoodies(event.id);
  const [open, setOpen] = useState<{ what: "add" } | { what: "edit" | "stock"; goodie: Goodie }>();
  const close = () => setOpen(undefined);
  const total = (key: "totalStock" | "distributed" | "remaining") => (goodies.data ?? []).reduce((sum, g) => sum + g[key], 0);
  const low = (goodies.data ?? []).filter(isLow);
  return (
    <>
      <PageHeader title="Goodies inventory" lead={`Stock for ${event.name}.`}>
        <Button variant="secondary" disabled={!goodies.data?.length} onClick={() => exportInventory(event.name, goodies.data ?? [])}><Download size={18} aria-hidden />Export</Button>
        <Button onClick={() => setOpen({ what: "add" })}><Plus size={18} aria-hidden />Add goodie</Button>
      </PageHeader>
      <div className="space-y-4">
        {goodies.data && goodies.data.length > 0 && (
          <StatStrip stats={[{ label: "Current stock", value: total("totalStock"), note: "Initial stock and additions" }, { label: "Distributed", value: total("distributed") }, { label: "Remaining", value: total("remaining") }]} />
        )}
        {low.length > 0 && (
          <p role="status" className="flex items-start gap-3 rounded-card border-[1.5px] border-obsidian bg-white px-5 py-3.5">
            <TriangleAlert size={20} className="mt-0.5 shrink-0" aria-hidden />
            <span><strong className="font-semibold">Running low:</strong> {low.map((g) => `${g.name} (${g.remaining} left)`).join(", ")}</span>
          </p>
        )}
        <Card flush><Loaded query={goodies}>{(list) => <InventoryTable goodies={list} onEdit={(goodie) => setOpen({ what: "edit", goodie })} onAddStock={(goodie) => setOpen({ what: "stock", goodie })} />}</Loaded></Card>
      </div>
      {open?.what === "add" && <AddGoodie eventId={event.id} onClose={close} />}
      {open?.what === "edit" && <EditGoodie goodie={open.goodie} onClose={close} />}
      {open?.what === "stock" && <AddStock goodie={open.goodie} onClose={close} />}
    </>
  );
}
