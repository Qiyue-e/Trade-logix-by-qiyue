import { describe, expect, it } from "vitest"
import * as d from "./index.ts"
import type { DealInput } from "./index.ts"

const T0 = Date.UTC(2026, 11, 24, 2, 15)
let n = 0
const deal = (p: Partial<DealInput> & { m?: number }): DealInput => {
  const { m = 0, ...rest } = p
  const id = String(++n)
  return { id, ticket: id, positionRef: "9", symbol: "EURUSD", entry: "IN", side: "buy", volume: "1", price: "1.1", sl: null, tp: null,
    profit: "0", commission: "0", swap: "0", fee: "0", brokerTimeMs: BigInt(T0 + m * 60_000), happenedAt: new Date(T0 + m * 60_000), ...rest }
}
const exampleA = () => [
  deal({ commission: "-2" }),
  deal({ m: 20, entry: "OUT", side: "sell", volume: "0.40", price: "1.101", profit: "40", commission: "-1" }),
  deal({ m: 45, entry: "OUT", side: "sell", volume: "0.60", price: "1.102", profit: "60", commission: "-2", swap: "-1" }),
]

describe("episode", () => {
  it("TL-07: dua kali keluar menjadi satu trade +94, P/L buku 37 di tengah", () => {
    const deals = exampleA()
    const mid = d.buildEpisodes("9", deals.slice(0, 2))
    expect(mid).toHaveLength(1)
    expect([mid[0].state, mid[0].openLots.toFixed(), mid[0].net.toFixed()]).toEqual(["partial", "0.6", "37"])
    const [e, ...rest] = d.buildEpisodes("9", deals.reverse())
    expect(rest).toHaveLength(0)
    expect([e.state, e.openLots.toFixed(), e.net.toFixed(), +e.closedAt! - +e.openedAt]).toEqual(["closed", "0", "94", 45 * 60_000])
    expect(e.exitPrice!.toFixed()).toBe("1.1016")
  })

  it("contoh B: pembalikan netting membagi komisi 7 menjadi 5 dan 2", () => {
    const eps = d.buildEpisodes("9", [deal({}), deal({ m: 5, entry: "INOUT", side: "sell", volume: "1.40", profit: "30", commission: "-7" })])
    expect(eps.map((e) => [e.side, e.state, e.commission.toFixed(), e.gross.toFixed()])).toEqual([["buy", "closed", "-5", "30"], ["sell", "open", "-2", "0"]])
    expect(eps[1].openLots.toFixed()).toBe("0.4")
    expect(eps[0].allocations[1].basis).toBe("estimated")
  })

  it("jumlah alokasi selalu sama dengan sumber pada pembagian tak habis", () => {
    for (let i = 1; i < 60; i++) {
      const src = { commission: `-${i / 7}`.slice(0, 12), fee: `-0.${i}3`, swap: "-0.17", profit: `${i}.01` }
      const eps = d.buildEpisodes("9", [deal({ volume: "0.33" }), deal({ m: 1, entry: "INOUT", side: "sell", volume: String(0.33 + i / 100), ...src })])
      const legs = eps.flatMap((e) => e.allocations).slice(1)
      for (const k of ["commission", "fee", "swap"] as const) expect(d.sum(legs.map((a) => a[k])).toFixed()).toBe(d.D(src[k]).toFixed())
      expect(d.sum(legs.map((a) => a.gross)).toFixed()).toBe(d.D(src.profit).toFixed())
    }
  })

  it("penutupan tanpa pembuka dan urutan ambigu masuk pemeriksaan", () => {
    expect(d.buildEpisodes("9", [deal({ entry: "OUT", side: "sell" })])[0]).toMatchObject({ state: "review", side: "buy", reasons: ["MISSING_ENTRY"] })
    const same = d.buildEpisodes("9", [deal({}), deal({ entry: "INOUT", side: "sell", volume: "2" })])
    expect(same.every((e) => e.reasons.includes("ORDER_AMBIGUOUS"))).toBe(true)
    expect(d.buildEpisodes("9", [deal({ happenedAt: null })])[0].reasons).toEqual(["TIME_UNCERTAIN"])
  })
})

describe("buku besar", () => {
  it("TL-10: arus modal tidak menjadi profit", () => {
    const deals = [{ kind: "balance", profit: "500", commission: 0, swap: 0, fee: 0 }, ...exampleA().map((x) => ({ ...x, kind: x.side! }))]
    expect(d.bookedPnl(deals).toFixed()).toBe("94")
    expect(d.reconcile({ start: 1000, end: 1494, ledger: d.D(94).plus(400), digits: 2 }).ok).toBe(true)
    expect(d.reconcile({ start: 1000, end: 1494.02, ledger: 494, digits: 2 }).ok).toBe(false)
  })
  it("BALANCE tanpa petunjuk menunggu konfirmasi", () => {
    expect(d.classifyLedger("balance", 500, "")).toMatchObject({ kind: "deposit", state: "unconfirmed" })
    expect(d.classifyLedger("balance", 500, "Deposit #1").state).toBe("confirmed")
    expect(d.classifyLedger("commission_daily", -3)).toMatchObject({ kind: "trading_cost", state: "confirmed" })
    expect(d.classifyLedger("jenis_baru", 1).state).toBe("unconfirmed")
  })
})

describe("statistik", () => {
  const mk = (xs: number[]) => xs.map((net, i) => ({ id: String(i), net, openedAt: new Date(T0 + i * 1e6), closedAt: new Date(T0 + i * 1e6 + 5e5) }))
  it("TL-17: lima trade contoh", () => {
    const s = d.tradeStats(mk([100, -40, 60, 0, -20]))
    expect([s.count, s.net, s.winRate.value, Number(s.profitFactor.value).toFixed(2), s.expectancy.value, s.breakeven]).toEqual([5, "100", "40", "2.67", "20", 1])
    expect([s.avgWin.value, s.avgLoss.value, s.best.value, s.worst.value, s.maxWinStreak, s.maxLossStreak]).toEqual(["80", "-30", "100", "-40", 1, 1])
  })
  it("tanpa sampel atau pembagi nol tidak menjadi nol", () => {
    expect(d.tradeStats([]).winRate).toEqual({ value: null, reason: "NO_SAMPLE" })
    expect(d.tradeStats(mk([5, 0])).profitFactor).toEqual({ value: null, reason: "NO_LOSS" })
  })
  it("rasio R", () => {
    expect(d.planRatio({ risk: 30, reward: 90 })!.toFixed()).toBe("3")
    expect(d.actualR({ net: 60, risk: 30 })!.toFixed()).toBe("2")
    expect(d.actualR({ net: 60, risk: null })).toBeNull()
  })
  it("sharpe 4,17 dan sortino 9,17", () => {
    const r = Array.from({ length: 10 }, () => ["0.02", "-0.01", "0"]).flat()
    const x = d.sharpeSortino(r)
    expect([Number(x.sharpe.value).toFixed(2), Number(x.sortino.value).toFixed(2)]).toEqual(["4.17", "9.17"])
    expect(d.sharpeSortino(Array(30).fill("0.1")).sharpe.reason).toBe("ZERO_DENOMINATOR")
    expect(d.sharpeSortino([...r.slice(1), null]).sharpe.reason).toBe("INSUFFICIENT_DAYS")
  })
  it("drawdown 25%, recovery 2,5 dan TWR 15,5%", () => {
    expect(d.maxDrawdown([100, 120, 90, 110])!.pct.toFixed()).toBe("0.25")
    expect(d.recoveryFactor([60, 20, 100]).value).toBe("2.5")
    const at = (m: number) => new Date(T0 + m * 60_000)
    const pts = [{ at: at(0), equity: 1000 }, { at: at(10), equity: 1100 }, { at: at(11), equity: 1600 }, { at: at(20), equity: 1680 }]
    const ok = d.twrIndex(pts, [{ at: at(10.5), amount: 500 }])
    expect("total" in ok && ok.total.toFixed()).toBe("0.155")
    expect(d.twrIndex([pts[0], pts[3]], [{ at: at(10), amount: 500 }])).toEqual({ unavailable: "MISSING_CUT_POINT" })
  })
})

describe("risiko", () => {
  const spec = { tickSize: "0.00001", tickLoss: "1", volumeMin: "0.01", volumeMax: "100", volumeStep: "0.01" }
  const base = { side: "buy" as const, entry: "1.10230", sl: "1.10000", budget: 50, spec, costPerLot: 10 }
  it("0,20 lot berisiko 48", () => {
    const r = d.positionSize(base)
    expect("volume" in r && [r.volume.toFixed(), r.risk.toFixed()]).toEqual(["0.2", "48"])
  })
  it("menolak SL salah arah dan hasil di bawah minimum", () => {
    expect(d.positionSize({ ...base, sl: "1.2" })).toEqual({ error: "SL_WRONG_SIDE" })
    expect(d.positionSize({ ...base, budget: 1 })).toEqual({ error: "BELOW_MINIMUM" })
  })
  it("TL-19: 10.000 ke 9.700 = 3% dan satu ambang 100", () => {
    const l = d.periodLoss({ start: 10000, flows: 0, now: 9700 })
    expect(l.pct!.toFixed()).toBe("3")
    expect(d.reachedThreshold(l.pct!, 3)).toBe(100)
    expect(d.reachedThreshold("2.4", 3)).toBe(80)
    expect(d.reachedThreshold("2.3", 3)).toBeNull()
  })
  it("posisi tanpa SL tidak dianggap nol risiko", () => {
    const p = { side: "buy" as const, volume: "1", entryPrice: "1.10230", symbol: "EURUSD" }
    const x = d.openExposure([{ ...p, sl: "1.1" }, { ...p, sl: null }], new Map([["EURUSD", spec]]))
    expect([x.risk.toFixed(), x.withoutSl]).toEqual(["230", 1])
  })
})

describe("waktu", () => {
  it("TL-02: 18.30 UTC menjadi 2 Juli di Jakarta", () => {
    const at = new Date("2026-07-01T18:30:00Z")
    expect([d.localDay(at, "Asia/Jakarta"), d.minuteOfDay(at, "Asia/Jakarta")]).toEqual(["2026-07-02", 90])
  })
  it("offset broker mengikuti DST dan menolak jam ganda", () => {
    const us = { type: "us_dst" as const, base: 120 }
    expect(d.brokerOffset(us, Date.UTC(2026, 6, 1, 12))).toBe(180)
    expect(d.brokerOffset(us, Date.UTC(2026, 0, 5, 12))).toBe(120)
    expect(d.brokerOffset({ type: "iana", zone: "Europe/Athens" }, Date.UTC(2026, 9, 25, 3, 30))).toBeNull()
    expect(d.brokerOffset({ type: "iana", zone: "Europe/Athens" }, Date.UTC(2026, 2, 29, 3, 30))).toBeNull()
    expect(d.brokerOffset(null, 0)).toBeNull()
  })
  it("reset harian dan pekanan", () => {
    const at = new Date("2026-12-24T03:00:00Z") // Kamis 10.00 WIB
    expect(d.periodStart(at, "Asia/Jakarta", 300, "day").toISOString()).toBe("2026-12-23T22:00:00.000Z")
    expect(d.periodStart(at, "Asia/Jakarta", 660, "day").toISOString()).toBe("2026-12-23T04:00:00.000Z")
    expect(d.periodStart(at, "Asia/Jakarta", 0, "week").toISOString()).toBe("2026-12-20T17:00:00.000Z")
  })
  it("sesi lintas tengah malam dan prioritas", () => {
    const s = (name: string, startMin: number, endMin: number, priority: number) => ({ id: name, name, timezone: "UTC", startMin, endMin, priority })
    const all = [s("Malam", 1320, 120, 2), s("Pagi", 60, 600, 1)]
    expect(d.matchSession(new Date("2026-01-01T01:30:00Z"), all)?.name).toBe("Pagi")
    expect(d.matchSession(new Date("2026-01-01T23:00:00Z"), all)?.name).toBe("Malam")
    expect(d.matchSession(new Date("2026-01-01T15:00:00Z"), all)).toBeNull()
  })
})

describe("lainnya", () => {
  it("TL-21: 4 dari 5 = 80, kosong tanpa skor", () => {
    expect(d.disciplineScore({ a: true, b: true, c: true, d: true, e: false }).score).toBe(80)
    expect(d.disciplineScore({ a: null })).toMatchObject({ score: null, unanswered: 1 })
  })
  it("dugaan balas dendam memerlukan 20 pembanding", () => {
    const t = Array.from({ length: 21 }, (_, i) => ({ id: String(i), symbol: "X", openedAt: new Date(T0 + i * 3.6e6), closedAt: new Date(T0 + i * 3.6e6 + 3.3e6), lots: i === 20 ? "0.2" : "0.1", net: "-5" }))
    expect(d.revengeCandidates(t)).toEqual(["20"])
    expect(d.revengeCandidates(t.slice(1))).toEqual([])
  })
  it("sel CSV tidak menjadi formula", () => {
    expect(d.csvRow(["=1+1", "-5.2", "a,b", "+cmd"])).toBe(`'=1+1,-5.2,"a,b",'+cmd\r\n`)
  })
  it("status koneksi", () => {
    const now = new Date(T0)
    const s = (age: number, x = {}) => d.connectionState({ source: "mt5", paired: true, stored: "online", lastSeen: new Date(T0 - age * 1000), brokerConnected: true, backlog: false, now, ...x })
    expect([s(15), s(16), s(60), s(61), s(1, { brokerConnected: false }), s(1, { stored: "review" })]).toEqual(["online", "stale", "stale", "offline", "offline", "review"])
  })
})

describe("snapshot TradingView", () => {
  it("menerima tautan snapshot dan menolak yang lain", () => {
    for (const v of ["https://www.tradingview.com/x/GQUVMzHi/", "tradingview.com/x/GQUVMzHi", "https://id.tradingview.com/x/GQUVMzHi/?utm=1", "https://s3.tradingview.com/snapshots/g/GQUVMzHi.png", "XAUUSD chart https://www.tradingview.com/x/GQUVMzHi/"]) expect(d.tradingViewSnapshot(v)).toEqual({ id: "GQUVMzHi" })
    expect(d.snapshotPath("GQUVMzHi")).toBe("g/GQUVMzHi.png")
    expect(d.tradingViewSnapshot("https://www.tradingview.com/chart/AbCdEf12/?symbol=OANDA%3AXAUUSD")).toEqual({ error: "CHART_LINK" })
    for (const v of ["", "halo", "https://tradingview.com.jahat.test/x/GQUVMzHi/", "https://www.tradingview.com@jahat.test/x/GQUVMzHi/", "https://jahattradingview.com/x/GQUVMzHi/", "http://127.0.0.1/x/GQUVMzHi/", "https://www.tradingview.com/x/../../a", "https://www.tradingview.com/x/a%2f..%2fb/", "file:///x/GQUVMzHi"]) expect(d.tradingViewSnapshot(v)).toEqual({ error: "NOT_SNAPSHOT" })
  })
})
