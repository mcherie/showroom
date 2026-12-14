"use client";

import { Clock, Flame } from "lucide-react";
import type { SortOption } from "@/app/actions/hot-takes";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

interface SortToggleProps {
  value: SortOption;
  onChange: (value: SortOption) => void;
}

export function SortToggle({ value, onChange }: SortToggleProps) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(v) => {
        if (v) onChange(v as SortOption);
      }}
      className="justify-start"
    >
      <ToggleGroupItem value="hot" aria-label="Sort by hottest">
        <Flame className="mr-1.5 h-4 w-4" />
        Hot
      </ToggleGroupItem>
      <ToggleGroupItem value="new" aria-label="Sort by newest">
        <Clock className="mr-1.5 h-4 w-4" />
        New
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
