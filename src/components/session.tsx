"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useApi, api } from "@/lib/client";
import { can as canFn, type Permission, type Role } from "@/lib/constants";

export type LabelPrinter = { width?: number; height?: number; across?: number; gap?: number; transportWidth?: number; transportHeight?: number };
export type Loc = { _id: string; name: string; code: string; type: "store" | "godown"; printer?: string; invoiceTemplate?: number; laserTemplate?: number; thermalTemplate?: number; afterBillAction?: string; stateCode?: string; selectable: boolean };
type Me = {
  user: { id: string; name: string; email: string; role: Role; locations: string[]; permissions: Permission[] };
  activeLocation: string | null;
  locations: Loc[];
  settings: { businessName?: string; tagline?: string; discountMode?: "both" | "either"; labelPrinter?: LabelPrinter } | null;
};
type Ctx = Me & { can: (p: Permission) => boolean; activeLoc: Loc | undefined; setLocation: (id: string) => Promise<void>; reload: () => void; stores: Loc[] };

const SessionCtx = createContext<Ctx | null>(null);

export function SessionProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const { data, mutate } = useApi<Me>("/api/auth/me", { revalidateOnFocus: true });
  const value = useMemo<Ctx | null>(() => {
    if (!data) return null;
    return {
      ...data,
      can: (p) => canFn(data.user.role, p),
      activeLoc: data.locations.find((l) => l._id === data.activeLocation),
      stores: data.locations.filter((l) => l.type === "store" && l.selectable),
      setLocation: async (id) => { await api("/api/auth/location", { body: { location: id } }); await mutate(); },
      reload: () => mutate(),
    };
  }, [data, mutate]);
  if (!value) return <>{fallback}</>;
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  const c = useContext(SessionCtx);
  if (!c) throw new Error("useSession outside provider");
  return c;
}
