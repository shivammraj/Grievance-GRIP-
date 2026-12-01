"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Repeat,
  ClipboardCheck,
  BarChart3,
  Search,
  ShieldAlert,
  UserCheck,
  Languages,
  UploadCloud,
  Bot,
  Settings,
  LogOut,
  LogIn,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import { AssistantDrawer } from "@/components/AssistantDrawer";
import { SettingsDrawer } from "@/components/SettingsDrawer";
import { GripLogo } from "@/components/GripLogo";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { DICT } from "@/lib/i18n";

export type Language = "en" | "hi";

interface AppShellContextValue {
  search: string;
  setSearch: (v: string) => void;
  district: string;
  setDistrict: (v: string) => void;
  service: string;
  setService: (v: string) => void;
  dateRange: string;
  setDateRange: (v: string) => void;
  lang: Language;
  setLang: (v: Language) => void;
  shadowMode: boolean;
  setShadowMode: (v: boolean) => void;
  openAssistant: (initialPrompt?: string) => void;
  openSettings: () => void;
}

const AppShellContext = createContext<AppShellContextValue>({
  search: "",
  setSearch: () => {},
  district: "all",
  setDistrict: () => {},
  service: "all",
  setService: () => {},
  dateRange: "30d",
  setDateRange: () => {},
  lang: "en",
  setLang: () => {},
  shadowMode: true,
  setShadowMode: () => {},
  openAssistant: () => {},
  openSettings: () => {},
});

export function useAppShell() {
  return useContext(AppShellContext);
}

const NAV_ITEMS = [
  { href: "/", labelEn: "Overview", labelHi: "सारांश", icon: LayoutDashboard },
  {
    href: "/repeat-intelligence",
    labelEn: "Repeat Intelligence",
    labelHi: "पुनरावृत्ति विश्लेषण",
    icon: Repeat,
  },
  {
    href: "/interventions",
    labelEn: "Interventions",
    labelHi: "हस्तक्षेप",
    icon: ClipboardCheck,
  },
  { href: "/analytics", labelEn: "Analytics", labelHi: "एनालिटिक्स", icon: BarChart3 },
  { href: "/upload", labelEn: "CSV Upload", labelHi: "CSV अपलोड", icon: UploadCloud },
];

const DISTRICTS = ["all", "Bhopal", "Indore", "Jabalpur", "Gwalior", "Ujjain"];

function getPageMeta(pathname: string, lang: Language) {
  if (pathname === "/") {
    return {
      title: lang === "en" ? "Overview" : "सारांश",
      breadcrumb: lang === "en" ? "GRIP / Overview" : "GRIP / सारांश",
    };
  }
  if (pathname.startsWith("/repeat-intelligence")) {
    return {
      title: lang === "en" ? "Repeat Intelligence" : "पुनरावृत्ति विश्लेषण",
      breadcrumb: lang === "en" ? "GRIP / Repeat Intelligence" : "GRIP / पुनरावृत्ति विश्लेषण",
    };
  }
  if (pathname.startsWith("/clusters/")) {
    const id = pathname.split("/clusters/")[1] || "";
    return {
      title: lang === "en" ? `Cluster ${id}` : `क्लस्टर ${id}`,
      breadcrumb:
        lang === "en" ? `GRIP / Repeat Intelligence / ${id}` : `GRIP / पुनरावृत्ति विश्लेषण / ${id}`,
    };
  }
  if (pathname.startsWith("/interventions")) {
    return {
      title: lang === "en" ? "Interventions" : "हस्तक्षेप",
      breadcrumb: lang === "en" ? "GRIP / Interventions" : "GRIP / हस्तक्षेप",
    };
  }
  if (pathname.startsWith("/analytics")) {
    return {
      title: lang === "en" ? "Analytics" : "एनालिटिक्स",
      breadcrumb: lang === "en" ? "GRIP / Analytics" : "GRIP / एनालिटिक्स",
    };
  }
  if (pathname.startsWith("/upload")) {
    return {
      title: lang === "en" ? "Import Grievance Data" : "शिकायत डेटा अपलोड",
      breadcrumb: lang === "en" ? "GRIP / CSV Upload" : "GRIP / CSV अपलोड",
    };
  }
  return { title: "GRIP", breadcrumb: "GRIP" };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 250);
  const [district, setDistrict] = useState("all");
  const [service, setService] = useState("all");
  const [dateRange, setDateRange] = useState("30d");
  const [lang, setLang] = useState<Language>("en");
  const [shadowMode, setShadowMode] = useState(true);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [initialPrompt, setInitialPrompt] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  function loadSettings() {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        if (typeof d.settings?.shadow_mode_enabled === "boolean") {
          setShadowMode(d.settings.shadow_mode_enabled);
        }
      })
      .catch(() => {});
  }

  useEffect(() => {
    loadSettings();
    if (typeof window !== "undefined") {
      const isSignedOut = window.sessionStorage.getItem("grip_signed_out") === "1";
      const isNarrowViewport =
        typeof window.matchMedia === "function" && window.matchMedia("(max-width: 767px)").matches;
      if (isSignedOut || isNarrowViewport) {
        Promise.resolve().then(() => {
          if (isSignedOut) setSignedOut(true);
          if (isNarrowViewport) setSidebarOpen(false);
        });
      }
    }
  }, []);

  function openAssistant(prompt?: string) {
    if (prompt) setInitialPrompt(prompt);
    setSidebarOpen(false);
    setAssistantOpen(true);
  }

  function handleLogout() {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("grip_signed_out", "1");
    }
    setSignedOut(true);
  }

  function handleSignIn() {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem("grip_signed_out");
    }
    setSignedOut(false);
  }

  const { title, breadcrumb } = getPageMeta(pathname, lang);
  const t = DICT[lang];

  if (signedOut) {
    return (
      <div className="min-h-screen bg-[#FAFAF9] text-[#252525] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-[#E7E5E4] bg-white p-8 shadow-sm space-y-6 text-center">
          <div className="flex flex-col items-center gap-3">
            <GripLogo size={48} />
            <div>
              <h1 className="text-lg font-bold text-[#252525]">{t.brandTitle}</h1>
              <p className="text-xs text-[#525252]">{t.brandSubtitle}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-[#252525]">{t.signedOutTitle}</h2>
            <p className="text-sm text-[#525252]">{t.signedOutDesc}</p>
          </div>

          <div className="rounded-lg border border-[#E7E5E4] bg-[#FEF0E3] px-3 py-2 text-xs font-medium text-[#252525] inline-flex items-center gap-1.5">
            <UserCheck className="h-3.5 w-3.5 text-[#C2410C]" aria-hidden="true" />
            <span>{t.roleLabel}</span>
          </div>

          <button
            type="button"
            onClick={handleSignIn}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#C2410C] text-white hover:bg-[#c26626] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>{t.signInBtn}</span>
          </button>

          <p className="text-[11px] text-[#525252]">{t.footerLeft}</p>
        </div>
      </div>
    );
  }

  return (
    <AppShellContext.Provider
      value={{
        search: debouncedSearch,
        setSearch,
        district,
        setDistrict,
        service,
        setService,
        dateRange,
        setDateRange,
        lang,
        setLang,
        shadowMode,
        setShadowMode,
        openAssistant,
        openSettings: () => setSettingsOpen(true),
      }}
    >
      <div className="flex min-h-screen bg-[#FAFAF9] text-[#252525]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-[#C2410C] focus:text-white focus:text-xs focus:font-semibold"
        >
          Skip to main content
        </a>
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 z-40 bg-black/40 md:hidden print:hidden"
          />
        )}
        {/* Left Sidebar (#202020) */}
        <aside
          id="primary-sidebar"
          aria-label="Sidebar navigation"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setSidebarOpen(false);
              document.getElementById("sidebar-toggle-btn")?.focus();
            }
          }}
          className={
            sidebarOpen
              ? "fixed inset-y-0 left-0 z-50 md:sticky md:top-0 md:z-auto h-screen overflow-y-auto w-64 shrink-0 bg-[#202020] text-neutral-200 flex flex-col justify-between print:hidden"
              : "hidden"
          }
        >
          <div>
            <div className="px-4 py-4 border-b border-neutral-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <GripLogo size={36} />
                <div>
                  <div className="text-sm font-bold tracking-tight text-white">{t.brandTitle}</div>
                  <div className="text-[11px] text-neutral-400">{t.brandSubtitle}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label={t.hideNavigation}
                className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-neutral-400 hover:bg-neutral-800 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Primary navigation" className="p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href) ||
                      (item.href === "/repeat-intelligence" && pathname.startsWith("/clusters/"));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] ${
                      active
                        ? "bg-[#C2410C] text-white"
                        : "text-neutral-300 hover:bg-neutral-800 hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{lang === "en" ? item.labelEn : item.labelHi}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="px-3 mt-4 space-y-2">
              <button
                type="button"
                onClick={() => openAssistant()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium bg-neutral-800 text-[#E89A5A] border border-neutral-700 hover:bg-neutral-700 transition-colors"
              >
                <Bot className="h-4 w-4" aria-hidden="true" />
                <span>{t.askAi}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  setSettingsOpen(true);
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-neutral-300 border border-neutral-800 hover:bg-neutral-800 hover:text-white transition-colors"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
                <span>{t.settings}</span>
              </button>
            </div>
          </div>

          <div className="p-4 border-t border-neutral-800 text-xs text-neutral-400 space-y-2">
            <div>
              <div className="font-medium text-neutral-200">{t.brandSubtitle}</div>
              <div>5 Pilot Districts • {shadowMode ? "Shadow Mode" : "Active Review"}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-neutral-300 bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 hover:text-white transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.logout}</span>
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="sticky top-0 z-30 print:hidden">
            {/* Persistent Shadow-Mode Banner */}
            <div
              role="status"
              className="bg-[#FFF7F0] border-b border-[#E7E5E4] px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#252525]"
            >
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#C2410C] shrink-0" aria-hidden="true" />
                <span>{shadowMode ? t.shadowEnabled : t.shadowDisabled}</span>
              </div>
              <Link
                href="/analytics#shadow-mode"
                className="text-[#C2410C] font-semibold hover:underline"
              >
                {t.configureShadow}
              </Link>
            </div>

            {/* Top Bar */}
            <header className="bg-white border-b border-[#E7E5E4] px-6 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  id="sidebar-toggle-btn"
                  type="button"
                  onClick={() => setSidebarOpen((prev) => !prev)}
                  aria-label={sidebarOpen ? t.hideNavigation : t.showNavigation}
                  aria-expanded={sidebarOpen}
                  aria-controls="primary-sidebar"
                  title={sidebarOpen ? t.hideNavigation : t.showNavigation}
                  className="inline-flex items-center justify-center h-9 w-9 rounded-lg border border-[#E7E5E4] bg-[#FAFAF9] text-[#252525] hover:bg-[#FFF7F0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] shrink-0"
                >
                  {sidebarOpen ? (
                    <PanelLeftClose className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
                  ) : (
                    <PanelLeftOpen className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
                  )}
                </button>
                <div>
                  <div className="text-xs text-[#525252]">
                    {t.portalTag} • {breadcrumb}
                  </div>
                  <h1 className="text-lg font-semibold text-[#252525]">{title}</h1>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (pathname !== "/repeat-intelligence") {
                      router.push(`/repeat-intelligence`);
                    }
                  }}
                  className="relative"
                >
                  <Search
                    className="h-4 w-4 text-[#525252] absolute left-2.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Search clusters or complaints"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={lang === "en" ? "Search clusters, IDs..." : "क्लस्टर खोजें..."}
                    className="pl-8 pr-3 py-1.5 text-sm border border-[#E7E5E4] rounded-lg bg-[#FAFAF9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
                  />
                </form>

                <select
                  aria-label="Select service department"
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  className="px-2.5 py-1.5 text-sm border border-[#E7E5E4] rounded-lg bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
                >
                  <option value="all">{t.allServices}</option>
                  <option value="Garbage">{t.svcGarbage}</option>
                  <option value="Water">{t.svcWater}</option>
                  <option value="Drainage">{t.svcDrainage}</option>
                  <option value="Streetlight">{t.svcStreetlight}</option>
                </select>

                <select
                  aria-label="Select district"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="px-2.5 py-1.5 text-sm border border-[#E7E5E4] rounded-lg bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
                >
                  {DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d === "all" ? t.allDistricts : d}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Select date range"
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value)}
                  className="px-2.5 py-1.5 text-sm border border-[#E7E5E4] rounded-lg bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
                >
                  <option value="7d">{t.last7d}</option>
                  <option value="30d">{t.last30d}</option>
                  <option value="90d">{t.last90d}</option>
                  <option value="180d">{t.last180d}</option>
                </select>

                <button
                  type="button"
                  onClick={() => setLang(lang === "en" ? "hi" : "en")}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-sm font-medium border border-[#E7E5E4] rounded-lg bg-white hover:bg-[#FFF7F0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
                  aria-label="Toggle language between English and Hindi"
                >
                  <Languages className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
                  <span>{lang === "en" ? "EN / हिंदी" : "हिंदी / EN"}</span>
                </button>

                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FEF0E3] text-[#252525] rounded-lg border border-[#E7E5E4]">
                  <UserCheck className="h-3.5 w-3.5 text-[#C2410C]" aria-hidden="true" />
                  <span>{t.roleLabel}</span>
                </div>
              </div>
            </header>
          </div>

          {/* Page Content */}
          <main id="main-content" className="flex-1 p-6">
            {children}
          </main>

          {/* Required Footer on every page */}
          <footer className="border-t border-[#E7E5E4] bg-white px-6 py-3 text-xs text-[#525252] flex items-center justify-between print:hidden">
            <span>{t.footerLeft}</span>
            <span>{t.footerRight}</span>
          </footer>
        </div>
      </div>

      <AssistantDrawer
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        district={district}
        service={service}
        pathname={pathname}
        initialPrompt={initialPrompt}
        onConsumedInitialPrompt={() => setInitialPrompt(undefined)}
      />

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSaved={() => {
          loadSettings();
        }}
      />
    </AppShellContext.Provider>
  );
}
