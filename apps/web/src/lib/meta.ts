import { useQuery } from "@tanstack/react-query"
import { api } from "./api"
import type { Limits } from "./session"

export type PlanId = "free" | "pro" | "premium"
export type Meta = { policyVersion: string; google: boolean; billing: boolean; ai: boolean; telegram: boolean; environment: string; phoneUrl: string | null; catalog: Record<PlanId, Limits> }
export const useMeta = () => useQuery({ queryKey: ["meta"], queryFn: () => api<Meta>("GET", "/meta"), staleTime: 300_000 })
