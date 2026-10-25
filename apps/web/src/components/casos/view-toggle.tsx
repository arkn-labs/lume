"use client";

import { LayoutGrid, List } from "lucide-react";
import { ChoiceGroup } from "@/components/canvas/canvas-controls";

export type ItemView = "grid" | "list";

const options = [
  { value: "grid", label: "Ver em grade", Icon: LayoutGrid },
  { value: "list", label: "Ver em lista", Icon: List },
] as const;

/** The board's grid and list switch, as the one segmented toggle (`ChoiceGroup`). */
export function ViewToggle({ view, onChange, className }: { view: ItemView; onChange: (view: ItemView) => void; className?: string }) {
  return <ChoiceGroup label="Modo de exibição" value={view} onChange={onChange} className={className}
    options={options.map(({ value, label, Icon }) => ({ value, label, icon: <Icon aria-hidden="true" /> }))} />;
}
