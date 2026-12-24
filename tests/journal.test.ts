import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import ExcelJS from "exceljs"
import sharp from "sharp"
import { boot, deal, range, type Env } from "./helper.ts"

let t: Env
beforeAll(async () => { t = await boot("tl_journal", { MT5_MAX_ACTIVE_ACCOUNTS: "2" }) })
afterAll(() => t.close())
const DAY = 86_400_000
const manual = (p: object = {}) => ({ symbol: "EURUSD", side: "buy", lot: "1", entryPrice: "1.1", exitPrice: "1.2", openedAt: "2026-07-01T18:00:00Z", closedAt: "2026-07-01T18:30:00Z", gross: "100", commission: "0", swap: "0", fee: "0", ...p })
const july = `${range(new Date("2026-06-30T00:00:00Z"), new Date("2026-07-31T00:00:00Z"))}`
const manualAccount = async (c: any, currency = "USD") => (await c.post("/accounts", { alias: "Manual", source: "manual", currency })).id

describe("jurnal", () => {
  it("TL-11: revisi lama menerima 409 dan tidak menimpa", async () => {
    const a = await t.signup("revisi")
    const acc = await manualAccount(a)
    const x = await a.post(`/accounts/${acc}/trades`, manual())
    const put = (revision: number, content: object) => a.call("PUT", `/trades/${x.id}/journal`, { revision, content: { reviewed: false, ...content } })
    expect((await put(0, { notes: "satu" })).body.revision).toBe(1)
    const [p, q] = await Promise.all([put(1, { notes: "tab A" }), put(1, { notes: "tab B" })])
    expect([p.status, q.status].sort()).toEqual([200, 409])
    const win = p.status === 200 ? "tab A" : "tab B"
    expect((await a.get(`/trades/${x.id}/journal`)).notes).toBe(win)
    expect((await a.get(`/trades/${x.id}/extras`)).revisions.map((r: any) => r.content.notes)).toEqual([win, "satu"])
    expect((await put(2, { reviewed: true })).body.code).toBe("REVIEW_INCOMPLETE")
    expect((await put(2, { reviewed: true, exitReason: "target" })).body.reviewed).toBe(true)
  })

  it("TL-12: trade manual berubah, nominal broker terkunci", async () => {
    const a = await t.signup("manual")
    const acc = await manualAccount(a)
    const x = await a.post(`/accounts/${acc}/trades`, manual())
    expect((await a.ok("PATCH", `/trades/${x.id}`, manual({ gross: "80", commission: "-2" }))).net).toBe("78")
    const ea = await t.terminal(a)
    await ea.push({ deals: [deal()] })
    const [m] = (await a.get(`/accounts/${ea.accountId}/trades`)).items
    expect((await a.call("PATCH", `/trades/${m.id}`, manual())).body.code).toBe("BROKER_DATA_LOCKED")
    expect((await a.call("DELETE", `/trades/${m.id}`)).status).toBe(403)
    expect((await a.call("POST", `/accounts/${ea.accountId}/trades`, manual())).body.code).toBe("NOT_MANUAL")
    expect((await a.call("POST", `/accounts/${acc}/trades`, manual({ lot: "0" }))).status).toBe(400)
    expect((await a.call("POST", `/accounts/${acc}/trades`, manual({ closedAt: "2026-07-01T17:00:00Z" }))).status).toBe(422)
    await a.ok("DELETE", `/trades/${x.id}`)
    expect((await a.get(`/accounts/${acc}/trades`)).items).toHaveLength(0)
  })

  it("TL-02 dan TL-13: kalender mengikuti zona, impas berbeda dari kosong, rincian cocok", async () => {
    const a = await t.signup("kalender")
    const acc = await manualAccount(a)
    await a.post(`/accounts/${acc}/trades`, manual())
    await a.post(`/accounts/${acc}/trades`, manual({ gross: "5", commission: "-5", openedAt: "2026-07-06T01:00:00Z", closedAt: "2026-07-06T02:00:00Z" }))
    const me = await a.get("/me")
    const { id: _, ...profile } = me
    const cal = async () => (await a.get(`/accounts/${acc}/calendar?${july}`)).items.map((d: any) => [d.day, d.pnl, d.count, d.wins])
    await a.ok("PATCH", "/me", { ...profile, timezone: "UTC" })
    expect(await cal()).toEqual([["2026-07-01", "100", 1, 1], ["2026-07-06", "0", 1, 0]])
    await a.ok("PATCH", "/me", { ...profile, timezone: "Asia/Jakarta" })
    expect(await cal()).toEqual([["2026-07-02", "100", 1, 1], ["2026-07-06", "0", 1, 0]])
    expect((await a.get(`/accounts/${acc}/trades`)).items[1].closedAt).toBe("2026-07-01T18:30:00.000Z")

    const ea = await t.terminal(a, { login: "77" })
    const at = new Date(Date.now() - DAY)
    await ea.push({ deals: [deal({ positionRef: "1", at, commission: "-3" }), deal({ positionRef: "2", at, commission: "-2" }), deal({ positionRef: "2", at: new Date(+at + 1000), entry: "OUT", kind: "sell", side: "sell", profit: "10" })] })
    const day = await a.get(`/accounts/${ea.accountId}/day?${range(new Date(+at - 60_000))}`)
    expect([day.total, day.closed.length, day.openCosts, day.rows.length]).toEqual(["5", 1, "-3", 3])
    expect((await a.get(`/accounts/${ea.accountId}/calendar?${range(new Date(+at - 60_000))}`)).items[0].pnl).toBe("5")
  })

  it("gambar diterbitkan ulang tanpa EXIF dan isi palsu ditolak", async () => {
    const a = await t.signup("gambar")
    const acc = await manualAccount(a)
    const x = await a.post(`/accounts/${acc}/trades`, manual())
    const j = await a.ok("PUT", `/trades/${x.id}/journal`, { revision: 0, content: { reviewed: false } })
    const img = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#f00" } }).withExif({ IFD0: { Copyright: "RAHASIA-LOKASI" } }).jpeg().toBuffer()
    const up = async (body: Buffer) => { const u = await a.post("/uploads", { mime: "image/jpeg", bytes: body.length, purpose: "journal" }); return { u, r: await a.call("PUT", new URL(u.url).pathname.replace("/v1", ""), body, { "content-type": "image/jpeg" }) } }
    expect((await up(Buffer.from("<script>alert(1)</script>"))).r.body.code).toBe("IMAGE_REJECTED")
    const { u } = await up(img)
    const shot = await a.post(`/journals/${j.id}/screenshots`, { uploadId: u.id, phase: "before" })
    const out = await a.call("GET", `/screenshots/${shot.id}/content`)
    expect(out.headers.get("content-type")).toBe("image/webp")
    expect((await sharp(out.raw).metadata()).exif).toBeUndefined()
    const other = await t.signup("gambar-lain")
    expect((await other.call("GET", `/screenshots/${shot.id}/content`)).status).toBe(404)
    await a.ok("DELETE", `/screenshots/${shot.id}`)
    expect((await a.call("GET", `/screenshots/${shot.id}/content`)).status).toBe(404)
    expect((await a.call("POST", "/uploads", { mime: "image/svg+xml", bytes: 10, purpose: "journal" })).status).toBe(422)
  })

  it("snapshot TradingView disalin ke jurnal dan tetap privat", async () => {
    const png = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#0af" } }).png().toBuffer()
    const seen: string[] = []
    // Pengganti s3.tradingview.com: yang tidak ada dijawab 403 seperti aslinya.
    const cdn = createServer((q, s) => {
      seen.push(q.url!)
      if (q.url === "/g/GQUVMzHi.png") s.writeHead(200, { "content-type": "image/png" }).end(png)
      else if (q.url === "/b/BukanGbr.png") s.writeHead(200).end("<html>")
      else if (q.url === "/p/PindahKe.png") s.writeHead(302, { location: "http://127.0.0.1:1/rahasia" }).end()
      else if (q.url === "/r/RaksasaX.png") s.writeHead(200).end(Buffer.alloc(11 * 1024 * 1024))
      else s.writeHead(403).end()
    }).listen(0, "127.0.0.1")
    await new Promise((ok) => cdn.once("listening", ok))
    process.env.TRADINGVIEW_SNAPSHOT_BASE = `http://127.0.0.1:${(cdn.address() as AddressInfo).port}`
    try {
      const a = await t.signup("tradingview")
      const x = await a.post(`/accounts/${await manualAccount(a)}/trades`, manual())
      const j = await a.ok("PUT", `/trades/${x.id}/journal`, { revision: 0, content: { reviewed: false } })
      const add = (url: string, c = a) => c.call("POST", `/journals/${j.id}/screenshots/tradingview`, { url, phase: "after" })
      const ok = await add("https://www.tradingview.com/x/GQUVMzHi/")
      expect([ok.status, ok.body.source]).toEqual([201, "https://www.tradingview.com/x/GQUVMzHi/"])
      const out = await a.call("GET", `/screenshots/${ok.body.id}/content`)
      expect([out.headers.get("content-type"), (await sharp(out.raw).metadata()).width]).toEqual(["image/webp", 60])
      expect((await a.get(`/trades/${x.id}/extras`)).screenshots).toMatchObject([{ phase: "after", source: "https://www.tradingview.com/x/GQUVMzHi/" }])

      const code = async (id: string) => (await add(`https://www.tradingview.com/x/${id}/`)).body.code
      expect(await Promise.all(["TidakAda", "BukanGbr", "PindahKe", "RaksasaX"].map(code))).toEqual(["SNAPSHOT_MISSING", "IMAGE_REJECTED", "SNAPSHOT_UNREACHABLE", "TOO_LARGE"])
      const before = seen.length
      expect((await add("https://www.tradingview.com/chart/AbCdEf12/")).body.code).toBe("CHART_LINK")
      expect((await add("http://169.254.169.254/x/GQUVMzHi/")).body.code).toBe("NOT_SNAPSHOT")
      const other = await t.signup("tradingview-lain")
      expect((await add("https://www.tradingview.com/x/GQUVMzHi/", other)).status).toBe(404)
      expect((await other.call("GET", `/screenshots/${ok.body.id}/content`)).status).toBe(404)
      expect(seen.length).toBe(before) // tautan yang ditolak dan jurnal orang lain tidak memicu unduhan

      for (let i = 1; i < 10; i++) expect((await add("https://www.tradingview.com/x/GQUVMzHi/")).status).toBe(201)
      expect((await add("https://www.tradingview.com/x/GQUVMzHi/")).body.code).toBe("TOO_MANY_IMAGES")
      await a.ok("DELETE", `/screenshots/${ok.body.id}`)
      expect((await a.call("GET", `/screenshots/${ok.body.id}/content`)).status).toBe(404)
    } finally { delete process.env.TRADINGVIEW_SNAPSHOT_BASE; cdn.close() }
  })
})

describe("evaluasi", () => {
  it("TL-16: akun USD dan EUR bertiket sama tetap terpisah", async () => {
    const a = await t.signup("multi")
    const [u, e] = [await t.terminal(a, { login: "1" }), await t.terminal(a, { login: "2", currency: "EUR" })]
    const pair = (profit: string) => [deal({ ticket: "5001", positionRef: "5001" }), deal({ ticket: "5002", positionRef: "5001", entry: "OUT", kind: "sell", side: "sell", profit, at: new Date() })]
    await u.push({ deals: pair("10"), snapshots: [u.snapshot("1010")] })
    await e.push({ deals: pair("-4"), snapshots: [e.snapshot("496")] })
    const view = async (id: string) => { const o = await a.get(`/accounts/${id}/overview`); return [o.currency, o.net, o.balance] }
    expect([await view(u.accountId), await view(e.accountId)]).toEqual([["USD", "10", "1010"], ["EUR", "-4", "496"]])
    expect((await u.send({ snapshots: [e.snapshot("1")] })).body.code).toBe("CURRENCY_MISMATCH")
  })

  it("TL-17 dan TL-14: statistik contoh sama di layar, CSV, dan XLSX", async () => {
    const a = await t.signup("statistik")
    const acc = await manualAccount(a)
    const nets = ["100", "-40", "60", "0", "-20"]
    for (const [i, gross] of nets.entries()) await a.post(`/accounts/${acc}/trades`, manual({ gross, symbol: i === 1 ? "=CMD()" : "EURUSD", openedAt: `2026-07-0${i + 1}T08:00:00Z`, closedAt: `2026-07-0${i + 1}T09:00:00Z` }))
    const r = await a.get(`/accounts/${acc}/analytics?${july}&groupBy=symbol`)
    const s = r.metrics.stats
    expect([r.sample, s.winRate.value, Number(s.profitFactor.value).toFixed(2), s.expectancy.value, s.breakeven, s.net]).toEqual([5, "40", "2.67", "20", 1, "100"])
    expect(r.metrics.recoveryFactor.value).toBe("2.5")
    expect(r.metrics.groups.map((g: any) => [g.key, g.count])).toEqual([["EURUSD", 4], ["=CMD()", 1]])
    expect(r.metrics.accountReturn).toEqual({ value: null, reason: "NO_SAMPLE" })

    const [from, to] = ["2026-06-30T00:00:00Z", "2026-07-31T00:00:00Z"]
    const report = async (format: string, more = {}) => {
      const j = await a.post(`/accounts/${acc}/reports`, { from, to, format, timezone: "Asia/Jakarta", includeNotes: false, ...more })
      await t.settle()
      const done = await a.get(`/jobs/${j.id}`)
      return { ...done, file: await a.call("GET", done.url.replace("http://localhost:3000/v1", "")) }
    }
    const csv = await report("csv")
    const lines = csv.file.raw.toString("utf8").replace("\uFEFF", "").trim().split("\r\n").map((l: string) => l.split(","))
    const col = lines[0].indexOf("net")
    expect(lines).toHaveLength(6)
    expect(lines.slice(1).reduce((n: number, l: string[]) => n + Number(l[col]), 0)).toBe(100)
    expect(lines[2][2]).toBe("'=CMD()")
    expect(lines[1][1]).toBe("manual_user_entry")
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load((await report("xlsx")).file.raw as any)
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Ringkasan", "Detail"])
    expect((await report("pdf")).file.raw.subarray(0, 5).toString()).toBe("%PDF-")

    // Tautan lama kedaluwarsa, tautan baru dibuat setelah otorisasi.
    const url = new URL(csv.url)
    url.searchParams.set("exp", String(Date.now() - 1))
    expect((await a.call("GET", url.pathname.replace("/v1", "") + url.search)).body.code).toBe("LINK_EXPIRED")
    const other = await t.signup("pengunduh")
    expect((await other.call("GET", csv.url.replace("http://localhost:3000/v1", ""))).status).toBe(404)
  })

  it("TL-18: strategi versi 2 tidak mengubah trade lama", async () => {
    const a = await t.signup("strategi")
    const acc = await manualAccount(a)
    const v1 = await a.post("/strategies", { name: "London", rules: ["[entry] Tunggu sweep", "[exit] Target 2R"] })
    const x = await a.post(`/accounts/${acc}/trades`, manual())
    await a.ok("PUT", `/trades/${x.id}/journal`, { revision: 0, content: { strategyId: v1.id, reviewed: false } })
    const v2 = await a.post(`/strategies/${v1.id}/versions`, { rules: ["[entry] Tunggu retest"] })
    expect([v2.version, v2.rules]).toEqual([2, ["[entry] Tunggu retest"]])
    expect((await a.get(`/trades/${x.id}/journal`)).strategyId).toBe(v1.id)
    expect((await a.get("/strategies")).items.map((s: any) => s.version)).toEqual([2])
    expect((await a.get("/strategies/history")).items.map((s: any) => [s.version, s.archived, s.rules.length])).toEqual([[2, false, 1], [1, true, 2]])
    await a.ok("DELETE", `/strategies/${v2.id}`)
    expect((await a.get(`/accounts/${acc}/journal?strategyId=${v1.id}`)).total).toBe(1)
  })

  it("TL-20: pratinjau impor tidak menulis sebelum konfirmasi", async () => {
    const a = await t.signup("impor")
    const acc = await manualAccount(a)
    const csv = Buffer.from("Simbol;Arah;Lot;Masuk;Keluar;Buka;Tutup;Hasil\nEURUSD;beli;0,10;1,1;1,2;2026-07-01 08:00;2026-07-01 09:00;1.250,50\nEURUSD;beli;0,10;1,1;1,2;2026-07-01 08:00;2026-07-01 09:00;1.250,50\nXAUUSD;jual;0;1;1;2026-07-01 08:00;2026-07-01 09:00;5\nXAUUSD;jual;0,2;2000;1990;2026-07-02 08:00;2026-07-02 09:00;-7\n")
    const run = async () => {
      const u = await a.post("/uploads", { mime: "text/csv", bytes: csv.length, purpose: "import" })
      await a.ok("PUT", `/uploads/${u.id}/content`, csv, { "content-type": "text/csv" })
      const j = await a.post(`/accounts/${acc}/imports`, { uploadId: u.id, timezone: "Asia/Jakarta", mapping: { symbol: "Simbol", side: "Arah", lot: "Lot", entryPrice: "Masuk", exitPrice: "Keluar", openedAt: "Buka", closedAt: "Tutup", gross: "Hasil", decimal: "," } })
      await t.settle()
      return { id: j.id, ...(await a.get(`/imports/${j.id}`)) }
    }
    const one = await run()
    expect([one.preview.valid, one.preview.errors.map((e: any) => e.line), one.preview.duplicates.map((e: any) => e.line)]).toEqual([2, [4], [3]])
    expect((await a.get(`/accounts/${acc}/trades`)).items).toHaveLength(0)
    await a.post(`/imports/${one.id}/confirm`, { confirm: true })
    await t.settle()
    const rows = (await a.get(`/accounts/${acc}/trades`)).items
    expect(rows.map((r: any) => [r.symbol, r.net, r.openedAt])).toEqual([["XAUUSD", "-7", "2026-07-02T01:00:00.000Z"], ["EURUSD", "1250.5", "2026-07-01T01:00:00.000Z"]])
    expect((await run()).preview.valid).toBe(0)
  })

  it("TL-21: skor disiplin 80 dan label dapat dikoreksi", async () => {
    const a = await t.signup("disiplin")
    const day = "2026-07-01"
    const habits = { a: true, b: true, c: true, d: true, e: false }
    const one = await a.post("/reflections", { day, mood: "tenang", habits, notes: "x" })
    const two = await a.post("/reflections", { day, mood: "FOMO", habits })
    expect(two.id).toBe(one.id)
    const [r] = (await a.get(`/reflections?from=${day}&to=${day}`)).items
    expect([r.mood, r.discipline.score]).toEqual(["FOMO", 80])
  })
})
