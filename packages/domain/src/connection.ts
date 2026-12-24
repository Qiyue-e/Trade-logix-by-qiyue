export type ConnState = "pending" | "importing" | "online" | "stale" | "offline" | "review" | "manual"

export function connectionState(p: {
  source: string; paired: boolean; stored: string | null; lastSeen: Date | null; brokerConnected: boolean; backlog: boolean; now?: Date
}): ConnState {
  if (p.source === "manual") return "manual"
  if (!p.paired) return p.stored === "pending" ? "pending" : "offline"
  if (p.stored === "review") return "review"
  if (!p.lastSeen) return "pending"
  const age = (+(p.now ?? new Date()) - +p.lastSeen) / 1000
  if (age > 60 || !p.brokerConnected) return "offline"
  if (p.stored === "importing") return "importing"
  return age > 15 || p.backlog ? "stale" : "online"
}

/** Kontrak ringkasan hanya mengenal empat status. */
export const contractStatus = (s: ConnState): "online" | "stale" | "offline" | "review" =>
  s === "manual" ? "online" : s === "pending" || s === "importing" ? "stale" : s
