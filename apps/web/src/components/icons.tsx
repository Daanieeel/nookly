"use client";

/// The website's icons: the desktop's own, under the same names, and the glass drawings its
/// sidebar and titlebar use, for the pictures of the app. Brand logos are the only ones taken
/// from elsewhere.

import { type GlassTheme, GlassIconProvider } from "@nookly/glass-icons";
import { type ReactNode, useSyncExternalStore } from "react";

export {
  ArrowLeftIcon,
  ArrowRightIcon,
  BookIcon,
  CalendarClockIcon,
  CalendarIcon,
  CardsIcon,
  ChartIcon,
  CheckIcon,
  CheckSquareIcon,
  CopyIcon,
  DashboardIcon,
  FeatherIcon,
  FileTimeIcon,
  GearIcon,
  type GlassIcon,
  GraduationCapIcon,
  NoteIcon,
  PinIcon,
  SearchIcon,
  SidebarLeftCollapseIcon,
  SlidersIcon,
  TrashIcon,
} from "@nookly/glass-icons";
export {
  type Icon,
  IconAlertTriangle,
  IconArrowRight,
  IconArrowUp,
  IconBook2,
  IconBrandGithub,
  IconBriefcase,
  IconCalendarDue,
  IconCalendarEvent,
  IconCalendarStats,
  IconCalendarWeek,
  IconCards,
  IconChalkboard,
  IconCheck,
  IconChecklist,
  IconChevronDown,
  IconChevronRight,
  IconCircleCheckFilled,
  IconCircleXFilled,
  IconCloudCheck,
  IconCode,
  IconDeviceDesktop,
  IconDeviceLaptop,
  IconDeviceMobile,
  IconDownload,
  IconExternalLink,
  IconEyeOff,
  IconFeather,
  IconFile,
  IconFileExport,
  IconFileTime,
  IconHome,
  IconInfoCircle,
  IconLayoutDashboard,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconList,
  IconLoader2,
  IconLock,
  IconMenu2,
  IconMoon,
  IconNotes,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
  IconRefresh,
  IconRepeat,
  IconReportAnalytics,
  IconScale,
  IconSchool,
  IconShieldCheck,
  IconStack2,
  IconStarFilled,
  IconSubtask,
  IconSun,
  IconTargetArrow,
  IconWifi,
  IconWifiOff,
  IconX,
} from "@nookly/frontend/components/icons";

/// The page's theme, which `ThemeScript` and the theme switch put on the root element.
function watchTheme(changed: () => void) {
  const watcher = new MutationObserver(changed);
  watcher.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => watcher.disconnect();
}

const pageTheme = (): GlassTheme =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

// The built page can't know the visitor's theme.
const builtTheme = (): GlassTheme => "light";

/// The page's theme, following the theme switch.
export function usePageTheme(): GlassTheme {
  return useSyncExternalStore(watchTheme, pageTheme, builtTheme);
}

/// Draws the glass for the page's theme, in grey as the desktop does.
export function SiteIconLooks({ children }: { children: ReactNode }) {
  const theme = usePageTheme();
  return (
    <GlassIconProvider theme={theme} tone="neutral" effects={false}>
      {children}
    </GlassIconProvider>
  );
}

/// For what is dark in both themes.
export function DarkIconLooks({ children }: { children: ReactNode }) {
  return (
    <GlassIconProvider theme="dark" tone="neutral" effects={false}>
      {children}
    </GlassIconProvider>
  );
}
