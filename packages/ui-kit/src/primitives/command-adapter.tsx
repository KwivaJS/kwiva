// The only file importing cmdk. Every export carries a Kwiva-owned prop type,
// because cmdk's inferred types reach into its internal Radix dialog.

import type { ReactNode } from "react";
import { Command as CommandPrimitive } from "cmdk";

export interface CommandRootProps {
  readonly className?: string;
  readonly children?: ReactNode;
  readonly shouldFilter?: boolean;
  readonly loop?: boolean;
}

export function CommandRoot(props: CommandRootProps): ReactNode {
  return <CommandPrimitive {...props} />;
}

export interface CommandInputProps {
  readonly className?: string;
  readonly placeholder?: string;
  readonly value?: string;
  readonly onValueChange?: (value: string) => void;
  readonly disabled?: boolean;
}

export function CommandInput(props: CommandInputProps): ReactNode {
  return <CommandPrimitive.Input {...props} />;
}

export interface CommandListProps {
  readonly className?: string;
  readonly children?: ReactNode;
}

export function CommandList(props: CommandListProps): ReactNode {
  return <CommandPrimitive.List {...props} />;
}

export interface CommandEmptyProps {
  readonly className?: string;
  readonly children?: ReactNode;
}

export function CommandEmpty(props: CommandEmptyProps): ReactNode {
  return <CommandPrimitive.Empty {...props} />;
}

export interface CommandGroupProps {
  readonly className?: string;
  readonly heading?: ReactNode;
  readonly children?: ReactNode;
}

export function CommandGroup(props: CommandGroupProps): ReactNode {
  return <CommandPrimitive.Group {...props} />;
}

export interface CommandItemProps {
  readonly className?: string;
  readonly children?: ReactNode;
  readonly value?: string;
  readonly disabled?: boolean;
  readonly onSelect?: () => void;
}

export function CommandItem(props: CommandItemProps): ReactNode {
  return <CommandPrimitive.Item {...props} />;
}

export interface CommandSeparatorProps {
  readonly className?: string;
}

export function CommandSeparator(props: CommandSeparatorProps): ReactNode {
  return <CommandPrimitive.Separator {...props} />;
}
