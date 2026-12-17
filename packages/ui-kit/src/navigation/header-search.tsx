// Reference header search: h-8 muted trigger with ⌘K, dialog at top third.

import { useEffect, useState, type ReactNode } from "react";

import { Icon } from "../icons";
import { Button } from "../primitives/shadcn/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "../primitives/shadcn/command";

export interface SearchGroup {
  readonly heading: string;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly type?: string;
    readonly icon?: string;
    readonly onSelect?: () => void;
  }>;
}

export interface HeaderSearchProps {
  readonly groups?: readonly SearchGroup[];
  readonly placeholder?: string;
  readonly onSearch?: (term: string) => void;
}

function SearchTrigger({
  placeholder,
  onOpen,
}: {
  placeholder: string;
  onOpen: () => void;
}): ReactNode {
  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        className="relative hidden w-64 rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-ring md:block"
        aria-label="Open search"
      >
        <Icon
          name="search"
          className="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
        />
        <div className="flex h-8 w-full items-center rounded-lg border border-border/70 bg-muted/30 pr-12 pl-8 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/50">
          {placeholder}
        </div>
        <kbd className="pointer-events-none absolute top-1/2 right-2 flex h-5 -translate-y-1/2 items-center gap-0.5 rounded border border-border/70 bg-background px-1.5 text-[10px] font-medium text-muted-foreground">
          <span>⌘</span>
          <span>K</span>
        </kbd>
      </button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="size-8 text-muted-foreground md:hidden"
        aria-label="Search"
        onClick={onOpen}
      >
        <Icon name="search" />
      </Button>
    </>
  );
}

function SearchResults({
  groups,
  close,
}: {
  groups: readonly SearchGroup[];
  close: () => void;
}): ReactNode {
  return (
    <CommandList>
      <CommandEmpty>No results found.</CommandEmpty>
      {groups.map((group, index) => (
        <div key={group.heading}>
          {index > 0 && <CommandSeparator />}
          <CommandGroup heading={group.heading}>
            {group.items.map((item) => (
              <CommandItem
                key={item.id}
                onSelect={() => {
                  item.onSelect?.();
                  close();
                }}
              >
                <Icon name={item.icon ?? "note"} />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.type !== undefined && (
                  <span className="w-20 shrink-0 text-right text-xs text-muted-foreground">
                    {item.type}
                  </span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        </div>
      ))}
    </CommandList>
  );
}

export function HeaderSearch({
  groups = [],
  placeholder = "Search...",
  onSearch,
}: HeaderSearchProps): ReactNode {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <SearchTrigger placeholder={placeholder} onOpen={() => setOpen(true)} />
      <CommandDialog open={open} onOpenChange={setOpen}>
        <Command>
          <CommandInput
            placeholder={placeholder}
            onValueChange={(value) => onSearch?.(value)}
          />
          <SearchResults groups={groups} close={() => setOpen(false)} />
        </Command>
      </CommandDialog>
    </>
  );
}
