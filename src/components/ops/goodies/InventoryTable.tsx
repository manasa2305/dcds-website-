"use client";

import { PackagePlus, Pencil } from "lucide-react";
import { formatNumber } from "@/lib/utils/format";
import type { Goodie } from "@/types";
import { Button, IconButton } from "../ui/Button";
import { Empty } from "../ui/States";
import { Table, type Column } from "../ui/Table";
import { StockBar, StockIndicator } from "./StockIndicator";

type Act = (goodie: Goodie) => void;

export function InventoryTable({ goodies, onEdit, onAddStock }: { goodies: Goodie[]; onEdit: Act; onAddStock: Act }) {
  const figure = (title: string, value: (g: Goodie) => number, spare?: boolean): Column<Goodie> => ({ title, numeric: true, spare, sort: value, cell: (g) => formatNumber(value(g)) });
  const columns: Column<Goodie>[] = [
    { title: "Item", lead: true, sort: (g) => g.name, cell: (g) => <span className="block min-w-36"><span className="block font-semibold max-md:text-lg">{g.name}</span><span className="mb-2 block text-sm text-muted">{g.description}</span><StockBar goodie={g} /></span> },
    { title: "Status", sort: (g) => g.remaining - g.lowStockAt, cell: (g) => <StockIndicator goodie={g} /> },
    figure("Initial stock", (g) => g.initialStock, true),
    figure("Current stock", (g) => g.totalStock),
    figure("Distributed", (g) => g.distributed),
    figure("Remaining", (g) => g.remaining),
    figure("Limit each", (g) => g.maxPerParticipant, true),
    {
      title: "Actions",
      cell: (g) => (
        <div className="flex justify-end gap-1 max-md:w-full max-md:justify-start max-md:pt-2">
          <Button variant="secondary" size="sm" onClick={() => onAddStock(g)} aria-label={`Add stock to ${g.name}`}><PackagePlus size={16} aria-hidden /><span className="md:max-xl:hidden">Add stock</span></Button>
          <IconButton label={`Edit ${g.name}`} onClick={() => onEdit(g)}><Pencil size={17} /></IconButton>
        </div>
      ),
    },
  ];
  return <Table caption="Goodies inventory" columns={columns} rows={goodies} rowKey={(g) => g.id} empty={<Empty title="There are no goodies for this event yet.">Add the first item, such as T-shirts, notebooks or ID cards.</Empty>} />;
}
