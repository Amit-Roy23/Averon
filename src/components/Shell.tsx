"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard, Wallet, ScanBarcode, ReceiptText, Undo2, Moon, Package, Boxes, ArrowLeftRight, ShoppingBag, Barcode, Users, Truck,
  BarChart3, Landmark, FolderTree, TicketPercent, Store, UserCog, BadgeCheck, Settings, LogOut, Menu, X, ChevronDown, MapPin, Check,
} from "lucide-react";
import { clsx } from "clsx";
import { Logo } from "./Logo";
import { useSession } from "./session";
import { CnApprovals } from "./CnApprovals";
import { useClickOutside, useToast } from "./ui";
import { api } from "@/lib/client";
import { ROLE_LABEL, type Permission } from "@/lib/constants";

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; perm?: Permission | Permission[] };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Overview", items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }] },
  { group: "Sales", items: [
    { href: "/pos", label: "Billing (POS)", icon: ScanBarcode, perm: "pos" },
    { href: "/sales", label: "Invoices", icon: ReceiptText, perm: "sales.view" },
    { href: "/returns", label: "Returns & Credit Notes", icon: Undo2, perm: "returns" },
    { href: "/day-close", label: "Day Close", icon: Moon, perm: "dayclose" },
    { href: "/expenses", label: "Expenses", icon: Wallet, perm: "expenses" },
  ] },
  { group: "Inventory", items: [
    { href: "/products", label: "Products", icon: Package, perm: ["products.view", "products.manage"] },
    { href: "/inventory", label: "Stock", icon: Boxes, perm: "inventory.view" },
    { href: "/transfers", label: "Stock Transfers", icon: ArrowLeftRight, perm: ["transfers.request", "transfers.approve"] },
    { href: "/purchases", label: "Purchases", icon: ShoppingBag, perm: "purchases.view" },
    { href: "/barcodes", label: "Barcode Management", icon: Barcode, perm: "inventory.view" },
  ] },
  { group: "Parties", items: [
    { href: "/customers", label: "Customers", icon: Users, perm: "customers.manage" },
    { href: "/suppliers", label: "Suppliers", icon: Truck, perm: "suppliers.manage" },
  ] },
  { group: "Insights", items: [
    { href: "/reports", label: "Reports", icon: BarChart3, perm: "reports.view" },
    { href: "/reports/gst", label: "GST Reports", icon: Landmark, perm: "reports.gst" },
  ] },
  { group: "Administration", items: [
    { href: "/categories", label: "Categories & Attributes", icon: FolderTree, perm: "categories.manage" },
    { href: "/offers", label: "Offers & Discounts", icon: TicketPercent, perm: "promos.manage" },
    { href: "/admin/salespeople", label: "Salespeople", icon: BadgeCheck, perm: "salespeople.manage" },
    { href: "/admin/locations", label: "Stores & Godowns", icon: Store, perm: "locations.manage" },
    { href: "/admin/users", label: "Users & Roles", icon: UserCog, perm: "users.manage" },
    { href: "/settings", label: "Settings", icon: Settings, perm: "settings.manage" },
  ] },
];

function useNav() {
  const { can } = useSession();
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || (Array.isArray(i.perm) ? i.perm.some(can) : can(i.perm))) })).filter((g) => g.items.length);
}

function isActive(path: string, href: string) {
  if (href === "/reports") return path === "/reports";
  return path === href || path.startsWith(href + "/");
}

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const nav = useNav();
  return (
    <nav className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-3 pb-6">
      {nav.map((g) => (
        <div key={g.group}>
          <div className="px-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-gold-200/60">{g.group}</div>
          <ul className="space-y-0.5">
            {g.items.map((i) => {
              const active = isActive(path, i.href);
              return (
                <li key={i.href}>
                  <Link href={i.href} onClick={onNavigate}
                    className={clsx("group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] transition",
                      active ? "bg-white/12 font-medium text-white shadow-[inset_3px_0_0_var(--color-gold-300)]" : "text-brand-100/80 hover:bg-white/6 hover:text-white")}>
                    <i.icon className={clsx("h-[18px] w-[18px] shrink-0", active ? "text-gold-300" : "text-brand-200/70 group-hover:text-gold-200")} />
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function LocationSwitcher() {
  const { stores, activeLoc, setLocation, user } = useSession();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useClickOutside(close);
  const { toast } = useToast();
  const router = useRouter();
  if (!stores.length) return null;
  const locked = user.role === "operator" && stores.length <= 1;
  return (
    <div className="relative" ref={ref}>
      <button disabled={locked} onClick={() => setOpen(!open)}
        className="flex max-w-[52vw] items-center gap-2 rounded-xl border border-cream-300 bg-white px-3 py-2 text-left text-sm shadow-sm transition hover:border-brand-300 disabled:cursor-default disabled:hover:border-cream-300 sm:max-w-xs">
        <MapPin className="h-4 w-4 shrink-0 text-brand-600" />
        <span className="truncate font-medium">{activeLoc?.name || "Select store"}</span>
        {!locked && <ChevronDown className="h-4 w-4 shrink-0 text-ink-400" />}
      </button>
      {open && (
        <div className="absolute left-0 z-40 mt-2 w-72 animate-fade-in rounded-2xl border border-cream-300 bg-white p-1.5 shadow-lift sm:left-auto sm:right-0">
          <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Working store</div>
          {stores.map((s) => (
            <button key={s._id} onClick={async () => { await setLocation(s._id); setOpen(false); toast(`Switched to ${s.name}`, "info"); router.refresh(); }}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-cream-100">
              <span><span className="font-medium">{s.name}</span><span className="ml-2 text-xs text-ink-400">{s.code}</span></span>
              {s._id === activeLoc?._id && <Check className="h-4 w-4 text-brand-600" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useClickOutside(close);
  async function logout() { await api("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 rounded-xl p-1 pr-2 hover:bg-cream-200">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-brand-600 to-brand-800 text-sm font-semibold text-gold-100">
          {user.name.split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase()}
        </span>
        <span className="hidden text-left leading-tight md:block">
          <span className="block text-sm font-medium">{user.name}</span>
          <span className="block text-[11px] text-ink-500">{ROLE_LABEL[user.role]}</span>
        </span>
        <ChevronDown className="hidden h-4 w-4 text-ink-400 md:block" />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-60 animate-fade-in rounded-2xl border border-cream-300 bg-white p-1.5 shadow-lift">
          <div className="border-b border-cream-200 px-3 py-2.5">
            <div className="font-medium">{user.name}</div>
            <div className="truncate text-xs text-ink-500">{user.email}</div>
          </div>
          <button onClick={logout} className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-red-700 hover:bg-red-50"><LogOut className="h-4 w-4" />Sign out</button>
        </div>
      )}
    </div>
  );
}

const MOBILE_TABS: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/pos", label: "Billing", icon: ScanBarcode, perm: "pos" },
  { href: "/sales", label: "Invoices", icon: ReceiptText, perm: "sales.view" },
  { href: "/inventory", label: "Stock", icon: Boxes, perm: "inventory.view" },
];

export function Shell({ children }: { children: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const path = usePathname();
  const { can } = useSession();
  useEffect(() => setDrawer(false), [path]);
  const tabs = MOBILE_TABS.filter((t) => !t.perm || can(t.perm as Permission)).slice(0, 4);
  const fullBleed = path.startsWith("/pos");

  return (
    <div className="min-h-dvh lg:pl-[264px]">
      {/* Desktop sidebar */}
      <aside className="brand-gradient fixed inset-y-0 left-0 z-30 hidden w-[264px] flex-col lg:flex">
        <div className="px-6 pb-6 pt-6"><Logo light /></div>
        <SideNav />
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-ink-900/50" onClick={() => setDrawer(false)} />
          <aside className="brand-gradient absolute inset-y-0 left-0 flex w-[84vw] max-w-[300px] animate-slide-up flex-col">
            <div className="flex items-center justify-between px-5 pb-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
              <Logo light />
              <button onClick={() => setDrawer(false)} className="rounded-lg p-2 text-white/80 hover:bg-white/10"><X className="h-5 w-5" /></button>
            </div>
            <SideNav onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-cream-300/70 bg-cream-100/85 px-3 backdrop-blur-md sm:px-5">
        <button onClick={() => setDrawer(true)} className="rounded-xl p-2 text-ink-700 hover:bg-cream-200 lg:hidden" aria-label="Menu"><Menu className="h-5 w-5" /></button>
        <div className="lg:hidden"><Logo compact /></div>
        <LocationSwitcher />
        <div className="flex-1" />
        <CnApprovals />
        <UserMenu />
      </header>

      <main className={clsx("mx-auto w-full pb-24 lg:pb-10", fullBleed ? "max-w-[1600px] px-2 pt-3 sm:px-4" : "max-w-[1400px] px-3 pt-5 sm:px-6 lg:px-8")}>{children}</main>

      {/* Mobile bottom tabs */}
      {!fullBleed && (
        <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid border-t border-cream-300 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, 1fr)` }}>
          {tabs.map((t) => {
            const active = isActive(path, t.href);
            return (
              <Link key={t.href} href={t.href} className={clsx("flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium", active ? "text-brand-700" : "text-ink-500")}>
                <t.icon className="h-5 w-5" />{t.label}
              </Link>
            );
          })}
          <button onClick={() => setDrawer(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-ink-500"><Menu className="h-5 w-5" />More</button>
        </nav>
      )}
    </div>
  );
}
