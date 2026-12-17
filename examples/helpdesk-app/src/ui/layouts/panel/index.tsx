// Ejected Panel layout: the app owns this file instead of the generated
// nav.gen wrapper (`kwiva publish panel-layout`). Static navigation mirrors
// the Panel manifest for the operations dashboard and the tickets resource.
import { PanelLayout } from "@kwivajs/panel/layout";
import type { LayoutProps } from "@kwivajs/ui";

const NAV = [
  { label: "Operations", href: "/panel", icon: "dashboard" },
  { label: "Tickets", href: "/panel/tickets", icon: "list-checks" },
] as const;

export default function PanelLayoutRoute(props: LayoutProps) {
  return (
    <PanelLayout
      {...props}
      nav={NAV}
      brand={{ title: "Help Desk Operations" }}
      theme={{ default: "system", density: "comfortable", allowSwitch: true }}
      header={{
        search: true,
        notifications: true,
        create: false,
        themeToggle: true,
        userMenu: true,
      }}
      layout={{ shell: "inset", collapsible: "icon", side: "left" }}
    />
  );
}
