// Public Icon component. Engine types never leak; props are Kwiva-owned.

import { createElement, type ComponentType, type ReactNode } from "react";

import { iconComponent, type IconName } from "./phosphor-adapter";

export interface IconGlyphProps {
  readonly size?: number | string;
  readonly weight?: "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
  readonly className?: string;
  readonly label?: string;
}

export interface IconProps extends IconGlyphProps {
  readonly name: IconName | string;
}

type IconComponent = ComponentType<IconGlyphProps>;

const extras = new Map<string, IconComponent>();

export function registerIcons(additions: Record<string, IconComponent>): void {
  for (const [name, component] of Object.entries(additions))
    extras.set(name, component);
}

export function Icon({
  name,
  size = 16,
  weight = "regular",
  className,
  label,
}: IconProps): ReactNode {
  const component = iconComponent(name as IconName) ?? extras.get(name);
  if (component === undefined) return null;
  return createElement(component, {
    size,
    weight,
    className,
    ...(label !== undefined ? { label } : {}),
  });
}
