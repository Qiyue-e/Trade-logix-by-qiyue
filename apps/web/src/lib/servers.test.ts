import { expect, test } from "vitest"
import { exnessServers, kindOf } from "./servers"

test("daftar server Exness sesuai sumbernya", () => {
  const [real, demo] = [exnessServers("real"), exnessServers("demo")]
  expect([real[0].servers.length, demo[0].servers.length]).toEqual([47, 16])
  expect(real[0].servers.slice(0, 2)).toEqual(["Exness-MT5Real", "Exness-MT5Real2"])
  for (const n of [13, 45, 47, 49]) expect(real[0].servers).not.toContain(`Exness-MT5Real${n}`)
  expect(real[0].servers.at(-1)).toBe("Exness-MT5Real51")
  expect(Object.fromEntries(real.map((g, i) => [g.name, g.servers.length + demo[i].servers.length]))).toEqual({ Exness: 63, "Exness Seychelles (SC)": 27, "Exness Curaçao (BV)": 27, "Exness Mauritius (MU)": 27, "Exness MENA": 44, "Exness Kenya (KE)": 7, "Exness Yordania (JO)": 4 })
  const all = [...real, ...demo].flatMap((g) => g.servers)
  expect(new Set(all).size).toBe(all.length)
  expect([kindOf("Exness-MT5Trial6"), kindOf("Exness-MT5Real36")]).toEqual(["demo", "real"])
})
