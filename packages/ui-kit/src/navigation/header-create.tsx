// Reference header Create button: rounded-full, dropdown of quick creates.

import type { ReactNode } from "react";

import { Icon } from "../icons";
import { Button } from "../primitives/shadcn/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../primitives/shadcn/dropdown-menu";

export interface CreateItem {
  readonly label: string;
  readonly icon?: string;
  readonly onSelect?: () => void;
  readonly group?: number;
}

export function HeaderCreate({
  items,
}: {
  readonly items: readonly CreateItem[];
}): ReactNode {
  const groups = new Map<number, CreateItem[]>();
  for (const item of items) {
    const list = groups.get(item.group ?? 0) ?? [];
    list.push(item);
    groups.set(item.group ?? 0, list);
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button size="sm" className="gap-1.5 rounded-full px-4">
            <Icon name="plus" />
            <span>Create</span>
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-52 p-2" sideOffset={6}>
        {[...groups.entries()].map(([group, list], index) => (
          <div key={group}>
            {index > 0 && <DropdownMenuSeparator />}
            <DropdownMenuGroup>
              {list.map((item) => (
                <DropdownMenuItem
                  key={item.label}
                  className="gap-2"
                  onClick={item.onSelect}
                >
                  <Icon name={item.icon ?? "plus"} />
                  <span>{item.label}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
