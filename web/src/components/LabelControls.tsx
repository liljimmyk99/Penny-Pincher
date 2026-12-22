import { TagIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Link } from "react-router";
import { useLabels } from "../api";

const ALL = "__all__";

/**
 * An expense's labels as badges; nothing when it has none.
 * @param props - The label ids.
 * @returns The badges.
 */
export function LabelBadges({ ids }: { ids: string[] }) {
  const labels = useLabels();
  return (labels.data ?? [])
    .filter((l) => ids.includes(l.id))
    .map((l) => (
      <Badge key={l.id} variant="outline">
        {l.name}
      </Badge>
    ));
}

/**
 * A button opening a checklist of the labels.
 * @param props - The chosen ids, what to do with a new choice, what the button is for (its name to
 *   assistive tech), and optional button text (an icon button without it).
 * @returns The menu.
 */
export function LabelPicker({
  value,
  onChange,
  name,
  text,
  className,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  name: string;
  text?: string;
  className?: string;
}) {
  const labels = useLabels();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {text ? (
          <Button type="button" variant="outline" className={className} aria-label={name}>
            <TagIcon aria-hidden="true" />
            {text}
          </Button>
        ) : (
          <Button type="button" variant="ghost" size="icon-sm" className={cn(value.length > 0 && "text-primary", className)} aria-label={name}>
            <TagIcon aria-hidden="true" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {(labels.data ?? []).map((l) => (
          <DropdownMenuCheckboxItem
            key={l.id}
            checked={value.includes(l.id)}
            // Stays open, so several can be ticked.
            onSelect={(e) => e.preventDefault()}
            onCheckedChange={(on) => onChange(on ? [...value, l.id] : value.filter((id) => id !== l.id))}
          >
            {l.name}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/settings/categories">Manage labels</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * A one-label filter.
 * @param props - The chosen id (undefined for all) and what to do with a new one.
 * @returns The select, or nothing without labels.
 */
export function LabelSelect({ value, onChange, className }: { value?: string; onChange: (id?: string) => void; className?: string }) {
  const labels = useLabels();
  if (!labels.data?.length) return null;
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? undefined : v)}>
      <SelectTrigger aria-label="Label" className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>Any label</SelectItem>
        {labels.data.map((l) => (
          <SelectItem key={l.id} value={l.id}>
            {l.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
