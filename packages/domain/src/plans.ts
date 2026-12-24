export type PlanId = "free" | "pro" | "premium"
export type Plan = { priceIdr: number; mt5Accounts: number; imageBytes: number; formats: string[]; aiPerMonth: number; email: boolean; telegram: boolean }
const MB = 1024 * 1024
export const PLANS: Record<PlanId, Plan> = {
  free: { priceIdr: 0, mt5Accounts: 1, imageBytes: 250 * MB, formats: ["csv"], aiPerMonth: 0, email: false, telegram: false },
  pro: { priceIdr: 149_000, mt5Accounts: 3, imageBytes: 5 * 1024 * MB, formats: ["csv", "xlsx", "pdf"], aiPerMonth: 4, email: true, telegram: false },
  premium: { priceIdr: 299_000, mt5Accounts: 10, imageBytes: 20 * 1024 * MB, formats: ["csv", "xlsx", "pdf"], aiPerMonth: 20, email: true, telegram: true },
}
