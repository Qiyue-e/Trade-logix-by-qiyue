"use client"
import { Suspense, type ReactNode } from "react"
import { Shell } from "@/components/shell"
import { Failed, Skeleton, Toasts } from "@/components/ui"
import { ScopeProvider } from "@/lib/scope"
import { MeGate } from "@/lib/session"

const Frame = () => <div className="mx-auto max-w-[1400px] space-y-4 p-6" role="status" aria-label="Memuat / Loading"><Skeleton className="h-10 w-60" /><div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-72" /></div>
export default function AppLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Frame />}><MeGate fallback={<Frame />} failed={(e, retry) => <div className="mx-auto max-w-lg p-6"><Failed error={e} retry={retry} /></div>}><ScopeProvider><Toasts><Shell>{children}</Shell></Toasts></ScopeProvider></MeGate></Suspense>
}
