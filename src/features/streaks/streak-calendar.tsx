import { ChevronLeft, ChevronRight, CircleCheck, CircleDot, CircleX, Clock, Coffee, Pause, Snowflake } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { formatLongDate } from "@/features/plans/format";
import { cn } from "@/lib/utils";
import { shiftMonth, weekdayNumber, type CalendarCell, type CellStatus, type Month } from "./calendar";

/*
 * Every status has an icon and its text, so none depends on colour. Text stays in the
 * foreground colour on all backgrounds. On phones the days are a list, one per row; from
 * the sm breakpoint they are a Monday-first grid.
 */
const STATUS: Record<Exclude<CellStatus, "none">, { label: string; icon: ReactNode; className: string }> = {
  studied: { label: "Studied", icon: <CircleCheck aria-hidden="true" />, className: "border-primary bg-muted font-medium" },
  rest: { label: "Rest day (automatic)", icon: <Coffee aria-hidden="true" />, className: "border-foreground/50" },
  freeze: { label: "Freeze (automatic)", icon: <Snowflake aria-hidden="true" />, className: "border-foreground/50" },
  missed: { label: "Missed", icon: <CircleX aria-hidden="true" />, className: "border-destructive" },
  paused: { label: "Paused", icon: <Pause aria-hidden="true" />, className: "border-dashed border-foreground/50" },
  today: { label: "Not studied yet", icon: <CircleDot aria-hidden="true" />, className: "" },
  upcoming: { label: "Upcoming", icon: <Clock aria-hidden="true" />, className: "border-dashed" },
};

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
// Written out in full, so Tailwind finds the class names.
const COLUMN = [
  "sm:col-start-1",
  "sm:col-start-2",
  "sm:col-start-3",
  "sm:col-start-4",
  "sm:col-start-5",
  "sm:col-start-6",
  "sm:col-start-7",
];

const monthName = (month: Month) => formatLongDate(`${month}-01`).slice(2);

export function MonthNav({
  month,
  range,
  href,
}: {
  month: Month;
  range: { first: Month; last: Month };
  href: (month: Month) => string;
}) {
  const link = buttonVariants({ variant: "outline", size: "lg" });
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  return (
    <div className="grid gap-3 sm:flex sm:items-center sm:justify-between">
      <h2 id="month-heading" className="text-lg font-semibold">
        {monthName(month)}
      </h2>
      <nav aria-label="Months" className="flex flex-wrap gap-2">
        {month > range.first && (
          <Link href={href(previous)} className={link}>
            <ChevronLeft aria-hidden="true" />
            <span className="sr-only">Previous month: </span>
            {monthName(previous)}
          </Link>
        )}
        {month < range.last && (
          <Link href={href(next)} className={link}>
            <span className="sr-only">Next month: </span>
            {monthName(next)}
            <ChevronRight aria-hidden="true" />
          </Link>
        )}
      </nav>
    </div>
  );
}

export function MonthGrid({ cells }: { cells: CalendarCell[] }) {
  return (
    <div className="grid gap-1.5">
      <div aria-hidden="true" className="hidden grid-cols-7 gap-1.5 text-center text-sm font-medium sm:grid">
        {WEEKDAYS.map((name) => (
          <span key={name}>{name.slice(0, 3)}</span>
        ))}
      </div>
      <ol aria-labelledby="month-heading" className="grid gap-1.5 sm:grid-cols-7">
        {cells.map(({ day, status, isToday }, index) => {
          const weekday = weekdayNumber(day);
          const style = status === "none" ? null : STATUS[status];
          return (
            <li
              key={day}
              aria-current={isToday ? "date" : undefined}
              className={cn(
                "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm sm:min-h-24 sm:flex-col sm:flex-nowrap sm:items-start sm:px-2",
                index === 0 && COLUMN[weekday - 1],
                style?.className ?? "border-transparent",
                isToday && "border-2 border-solid border-primary",
              )}
            >
              <span className="flex min-w-16 flex-wrap gap-x-1 sm:min-w-0">
                <span className="sm:sr-only">{WEEKDAYS[weekday - 1].slice(0, 3)}</span>
                <span className="font-medium">{Number(day.slice(8))}</span>
                {isToday && <span className="font-semibold">Today</span>}
              </span>
              {style ? (
                <span className="flex min-w-0 items-center gap-1 sm:flex-col sm:items-start sm:text-xs [&_svg]:size-4 [&_svg]:shrink-0">
                  {style.icon}
                  <span className="min-w-0 break-words">{style.label}</span>
                </span>
              ) : (
                <span className="sr-only">Not part of this plan</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
