import { TriangleAlert } from "lucide-react";
import { formatNumber } from "@/lib/utils/format";
import type { Goodie } from "@/types";
import { Badge } from "../ui/Badge";

export const isLow = (g: Goodie) => g.remaining <= g.lowStockAt;

export function StockIndicator({ goodie: g }: { goodie: Goodie }) {
  if (g.remaining === 0) return <Badge tone="solid"><TriangleAlert size={14} aria-hidden />Out of stock</Badge>;
  if (isLow(g)) return <Badge tone="strong"><TriangleAlert size={14} aria-hidden />Low stock</Badge>;
  return <Badge>In stock</Badge>;
}

/** How much of the stock has gone. */
export function StockBar({ goodie: g }: { goodie: Goodie }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-wash" role="img" aria-label={`${formatNumber(g.distributed)} of ${formatNumber(g.totalStock)} distributed`}>
      <div className="h-full bg-obsidian" style={{ width: `${g.totalStock ? (g.distributed / g.totalStock) * 100 : 0}%` }} />
    </div>
  );
}
