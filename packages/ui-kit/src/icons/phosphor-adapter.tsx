// The ONLY file importing @phosphor-icons/react at runtime. Per-icon subpath
// imports keep the bundle small and the name registry closed.

import type { ComponentType } from "react";
import type { IconProps } from "@phosphor-icons/react";

import { Pulse } from "@phosphor-icons/react/dist/ssr/Pulse";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr/ArrowLeft";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr/ArrowRight";
import { ArrowSquareOut } from "@phosphor-icons/react/dist/ssr/ArrowSquareOut";
import { ArrowsDownUp } from "@phosphor-icons/react/dist/ssr/ArrowsDownUp";
import { Bell } from "@phosphor-icons/react/dist/ssr/Bell";
import { Buildings } from "@phosphor-icons/react/dist/ssr/Buildings";
import { BuildingOffice } from "@phosphor-icons/react/dist/ssr/BuildingOffice";
import { CalendarDots } from "@phosphor-icons/react/dist/ssr/CalendarDots";
import { CaretRight } from "@phosphor-icons/react/dist/ssr/CaretRight";
import { CaretUpDown } from "@phosphor-icons/react/dist/ssr/CaretUpDown";
import { ChartLineUp } from "@phosphor-icons/react/dist/ssr/ChartLineUp";
import { Check } from "@phosphor-icons/react/dist/ssr/Check";
import { CheckCircle } from "@phosphor-icons/react/dist/ssr/CheckCircle";
import { Clock } from "@phosphor-icons/react/dist/ssr/Clock";
import { Database } from "@phosphor-icons/react/dist/ssr/Database";
import { DotsThree } from "@phosphor-icons/react/dist/ssr/DotsThree";
import { DownloadSimple } from "@phosphor-icons/react/dist/ssr/DownloadSimple";
import { Eye } from "@phosphor-icons/react/dist/ssr/Eye";
import { Folder } from "@phosphor-icons/react/dist/ssr/Folder";
import { Gear } from "@phosphor-icons/react/dist/ssr/Gear";
import { Handshake } from "@phosphor-icons/react/dist/ssr/Handshake";
import { Heartbeat } from "@phosphor-icons/react/dist/ssr/Heartbeat";
import { ListChecks } from "@phosphor-icons/react/dist/ssr/ListChecks";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { Monitor } from "@phosphor-icons/react/dist/ssr/Monitor";
import { Moon } from "@phosphor-icons/react/dist/ssr/Moon";
import { Note } from "@phosphor-icons/react/dist/ssr/Note";
import { Paperclip } from "@phosphor-icons/react/dist/ssr/Paperclip";
import { PencilSimple } from "@phosphor-icons/react/dist/ssr/PencilSimple";
import { Plus } from "@phosphor-icons/react/dist/ssr/Plus";
import { Plug } from "@phosphor-icons/react/dist/ssr/Plug";
import { ShieldCheck } from "@phosphor-icons/react/dist/ssr/ShieldCheck";
import { SidebarSimple } from "@phosphor-icons/react/dist/ssr/SidebarSimple";
import { SignOut } from "@phosphor-icons/react/dist/ssr/SignOut";
import { Sparkle } from "@phosphor-icons/react/dist/ssr/Sparkle";
import { SquaresFour } from "@phosphor-icons/react/dist/ssr/SquaresFour";
import { Sun } from "@phosphor-icons/react/dist/ssr/Sun";
import { Target } from "@phosphor-icons/react/dist/ssr/Target";
import { Trash } from "@phosphor-icons/react/dist/ssr/Trash";
import { Tray } from "@phosphor-icons/react/dist/ssr/Tray";
import { UserCircle } from "@phosphor-icons/react/dist/ssr/UserCircle";
import { Users } from "@phosphor-icons/react/dist/ssr/Users";
import { Warning } from "@phosphor-icons/react/dist/ssr/Warning";
import { WebhooksLogo } from "@phosphor-icons/react/dist/ssr/WebhooksLogo";
import { X } from "@phosphor-icons/react/dist/ssr/X";

export type IconName =
  | "activity"
  | "arrow-left"
  | "arrow-right"
  | "external"
  | "sort"
  | "bell"
  | "buildings"
  | "building"
  | "calendar"
  | "chevron-right"
  | "chevron-up-down"
  | "chart"
  | "check"
  | "check-circle"
  | "clock"
  | "database"
  | "dots"
  | "download"
  | "eye"
  | "folder"
  | "gear"
  | "handshake"
  | "heartbeat"
  | "list-checks"
  | "search"
  | "monitor"
  | "moon"
  | "note"
  | "paperclip"
  | "pencil"
  | "plus"
  | "plug"
  | "shield"
  | "sign-out"
  | "sparkle"
  | "dashboard"
  | "sun"
  | "target"
  | "sidebar"
  | "trash"
  | "tray"
  | "user"
  | "users"
  | "warning"
  | "webhooks"
  | "x";

const ICONS: Record<IconName, ComponentType<IconProps>> = {
  activity: Pulse,
  "arrow-left": ArrowLeft,
  "arrow-right": ArrowRight,
  external: ArrowSquareOut,
  sort: ArrowsDownUp,
  bell: Bell,
  buildings: Buildings,
  building: BuildingOffice,
  calendar: CalendarDots,
  "chevron-right": CaretRight,
  "chevron-up-down": CaretUpDown,
  chart: ChartLineUp,
  check: Check,
  "check-circle": CheckCircle,
  clock: Clock,
  database: Database,
  dots: DotsThree,
  download: DownloadSimple,
  eye: Eye,
  folder: Folder,
  gear: Gear,
  handshake: Handshake,
  heartbeat: Heartbeat,
  "list-checks": ListChecks,
  search: MagnifyingGlass,
  monitor: Monitor,
  moon: Moon,
  note: Note,
  paperclip: Paperclip,
  pencil: PencilSimple,
  plus: Plus,
  plug: Plug,
  shield: ShieldCheck,
  sidebar: SidebarSimple,
  "sign-out": SignOut,
  sparkle: Sparkle,
  dashboard: SquaresFour,
  sun: Sun,
  target: Target,
  trash: Trash,
  tray: Tray,
  user: UserCircle,
  users: Users,
  warning: Warning,
  webhooks: WebhooksLogo,
  x: X,
};

export function iconComponent(
  name: IconName
): ComponentType<IconProps> | undefined {
  return ICONS[name];
}

export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** Reference lucide names → canonical Kwiva icon names. */
export const LUCIDE_TO_PHOSPHOR: Readonly<Record<string, IconName>> = {
  Activity: "activity",
  ArrowLeft: "arrow-left",
  ArrowRight: "arrow-right",
  ArrowUpDown: "sort",
  Bell: "bell",
  Building2: "building",
  Buildings: "buildings",
  CalendarDays: "calendar",
  ChartNoAxesCombined: "chart",
  Check: "check",
  ChevronRight: "chevron-right",
  ChevronsUpDown: "chevron-up-down",
  CircleDollarSign: "chart",
  ClipboardCheck: "list-checks",
  Clock: "clock",
  Database: "database",
  Download: "download",
  Eye: "eye",
  FileText: "note",
  FingerprintPattern: "shield",
  Folder: "folder",
  Gear: "gear",
  Handshake: "handshake",
  LayoutDashboard: "dashboard",
  Mail: "note",
  MapPin: "folder",
  Megaphone: "sparkle",
  MessageSquare: "note",
  MoreHorizontal: "dots",
  Paperclip: "paperclip",
  Pencil: "pencil",
  Phone: "note",
  Plug: "plug",
  Plus: "plus",
  Search: "search",
  Settings: "gear",
  ShieldCheck: "shield",
  Target: "target",
  Trash: "trash",
  User: "user",
  UserRound: "user",
  Users: "users",
  Webhook: "webhooks",
  X: "x",
};
