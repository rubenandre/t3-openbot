import { useGT } from "gt-react";
import { RefreshCwIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../components/ui/button";
import { Spinner } from "../components/ui/spinner";
import { toastManager } from "../components/ui/toast";
import { cn } from "../lib/utils";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import type { OpenBotData } from "./useOpenBotData";

export function showOpenBotError(title: string, error: unknown): void {
  toastManager.add({
    type: "error",
    title,
    ...(error instanceof Error && error.message ? { description: error.message } : {}),
  });
}

/** A scrolling page, as wide as the chat and with its themed background, so switching tabs does not move the content. */
export function OpenBotPage({ children }: { readonly children: ReactNode }) {
  return (
    <div
      {...workspaceAreaProps("conversation", 1)}
      className="chat-composer-lane min-h-0 flex-1 overflow-y-auto overscroll-y-contain scrollbar-gutter-both bg-background py-5"
    >
      <div className="mx-auto flex min-h-full w-full min-w-0 max-w-(--chat-content-max-width) flex-col gap-4">
        {children}
      </div>
    </div>
  );
}

/** The same page for screens with columns. */
export function OpenBotWidePage({ children }: { readonly children: ReactNode }) {
  return (
    <div
      {...workspaceAreaProps("conversation", 1)}
      className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain bg-background px-5 py-5 scrollbar-gutter-both"
    >
      <div className="mx-auto flex min-h-full w-full max-w-5xl min-w-0 flex-col gap-4">
        {children}
      </div>
    </div>
  );
}

/** One choice out of a short row, in the look of the header's tabs. */
export function OpenBotPills<Id extends string>({
  label,
  items,
  current,
  onSelect,
}: {
  readonly label: string;
  readonly items: readonly { readonly id: Id; readonly label: string }[];
  readonly current: Id;
  readonly onSelect: (id: Id) => void;
}) {
  return (
    <nav
      aria-label={label}
      className="flex min-w-0 shrink items-center gap-0.5 overflow-x-auto [scrollbar-width:none]"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-current={item.id === current ? "page" : undefined}
          onClick={() => onSelect(item.id)}
          className={cn(
            "h-7 max-w-56 shrink-0 cursor-pointer truncate rounded-md px-2 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            item.id === current
              ? "bg-accent text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}

export function OpenBotSection({
  title,
  action,
  children,
}: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex h-7 items-center justify-between gap-3 px-1">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function OpenBotRows({ children }: { readonly children: ReactNode }) {
  return (
    <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/80 bg-background/85">
      {children}
    </ul>
  );
}

/** Shows the loaded list, or why there is nothing to show. */
export function OpenBotLoaded<T>({
  source,
  empty,
  children,
}: {
  readonly source: OpenBotData<readonly T[]>;
  readonly empty: string;
  readonly children: (items: readonly T[]) => ReactNode;
}) {
  const gt = useGT();
  if (source.data !== null && source.data.length > 0) return children(source.data);
  if (source.error !== null) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-10 text-center text-sm text-muted-foreground">
        <p className="max-w-md wrap-anywhere">{source.error}</p>
        <Button type="button" size="sm" variant="outline" onClick={source.reload}>
          <RefreshCwIcon />
          {gt`Try again`}
        </Button>
      </div>
    );
  }
  if (source.data === null) {
    return (
      <div role="status" className="flex justify-center py-10 text-muted-foreground">
        <Spinner size="sm" aria-label={gt`Loading`} />
      </div>
    );
  }
  return (
    <p className="rounded-xl border border-dashed border-border px-6 py-8 text-center text-sm text-balance text-muted-foreground">
      {empty}
    </p>
  );
}
