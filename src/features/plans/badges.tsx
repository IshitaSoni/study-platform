import { CalendarClock, Check, CircleCheck, Clock, Pause, Play, RotateCw, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { ItemState } from "./overview";
import type { PlanStatus } from "./status";

/*
 * Badges always carry a text label, so state never depends on colour or an icon alone.
 * Icons sit next to their label and are hidden from screen readers (the label is their
 * text alternative). Text uses foreground colours only, so contrast stays above 4.5:1 on
 * both the card and the muted background, in light and dark mode.
 */

function Badge({ icon, children, className }: { icon: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3.5",
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

export function PlanStatusBadge({ status }: { status: PlanStatus }) {
  switch (status) {
    case "active":
      return (
        <Badge icon={<Play aria-hidden="true" />} className="border-primary bg-primary text-primary-foreground">
          Active
        </Badge>
      );
    case "paused":
      return (
        <Badge icon={<Pause aria-hidden="true" />} className="border-foreground/50 bg-background text-foreground">
          Paused
        </Badge>
      );
    default:
      return (
        <Badge icon={<CircleCheck aria-hidden="true" />} className="border-foreground/50 bg-background text-foreground">
          Completed
        </Badge>
      );
  }
}

const ITEM_BADGES: Record<ItemState, { label: string; icon: ReactNode; className: string }> = {
  done: { label: "Done", icon: <Check aria-hidden="true" />, className: "border-foreground/50 bg-muted text-foreground" },
  today: { label: "Today", icon: <Sun aria-hidden="true" />, className: "border-primary bg-primary text-primary-foreground" },
  upcoming: { label: "Upcoming", icon: <Clock aria-hidden="true" />, className: "border-border text-foreground" },
  overdue: {
    label: "Overdue",
    icon: <CalendarClock aria-hidden="true" />,
    className: "border-destructive text-destructive font-semibold",
  },
  rescheduled: {
    label: "Moved to a later day",
    icon: <RotateCw aria-hidden="true" />,
    className: "border-dashed border-foreground/50 text-foreground",
  },
  paused: { label: "On hold", icon: <Pause aria-hidden="true" />, className: "border-dashed border-foreground/50 text-foreground" },
};

export function ItemStateBadge({ state }: { state: ItemState }) {
  const badge = ITEM_BADGES[state];
  return (
    <Badge icon={badge.icon} className={badge.className}>
      {badge.label}
    </Badge>
  );
}
