import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { balance, boot, deal, listen, range, type Env } from "./helper.ts"

let t: Env
beforeAll(async () => { t = await boot("tl_episodes") })
afterAll(() => t.close())
const ago = (min: number) => new Date(Date.now() - min * 60_000)
/** Contoh A pada PRD: beli 1,00 lalu keluar 0,40 dan 0,60 dengan hasil bersih 94. */
const exampleA = (ref = "501") => [
  deal({ positionRef: ref, at: ago(60), commission: "-2" }),
  deal({ positionRef: ref, at: ago(40), kind: "sell", side: "sell", entry: "OUT", volume: "0.40", price: "1.101", profit: "40", commission: "-1" }),
  deal({ positionRef: ref, at: ago(15), kind: "sell", side: "sell", entry: "OUT", volume: "0.60", price: "1.102", profit: "60", commission: "-2", swap: "-1" }),
]
const position = (p: object = {}) => ({ positionRef: "501", ticket: "501", symbol: "EURUSD", side: "buy", volume: "1.00", entryPrice: "1.1", price: "1.1005", sl: "1.098", tp: "1.104", floating: "50", swap: "0", openedAt: ago(60).toISOString(), observedAt: new Date().toISOString(), ...p })

describe("posisi dan episode", () => {
  it("TL-06 dan TL-07: SL tampil sekali, parsial tetap satu trade, urutan WSS tanpa celah", async () => {
    const a = await t.signup("posisi")
    const ea = await t.terminal(a)
    await ea.heartbeat()
    const [open, part, close] = exampleA()
    await ea.push({ deals: [open], positions: [position()], completePositions: true, snapshots: [ea.snapshot("998", "50")] })
    const { cursor } = await a.get(`/accounts/${ea.accountId}/overview`)
    const ws = a.live()
    const l = listen(ws)
    await l.open()
    ws.send(JSON.stringify({ type: "subscribe", accountId: ea.accountId, afterSeq: cursor }))
    await l.until((e) => e.type === "subscribed")

    await ea.push({ positions: [position({ sl: "1.0995", observedAt: new Date().toISOString() })], completePositions: true })
    await ea.push({ positions: [position({ sl: "1.0995", floating: "55" })], completePositions: true })
    expect((await l.until((e) => e.type === "position.updated")).data).toEqual({ positionRef: "501", sl: "1.0995", tp: "1.104" })
    expect((await a.get(`/accounts/${ea.accountId}/positions`)).items[0].sl).toBe("1.0995")

    await ea.push({ deals: [part], positions: [position({ volume: "0.60", sl: "1.0995" })], completePositions: true })
    expect((await l.until((e) => e.type === "position.partial")).data).toEqual({ positionRef: "501", remaining: "0.6", bookedNet: "37" })
    let o = await a.get(`/accounts/${ea.accountId}/overview`)
    expect([o.net, o.closedCount]).toEqual(["37", 0])

    await ea.push({ deals: [close], positions: [], completePositions: true, snapshots: [ea.snapshot("1094")] })
    await ea.push({ deals: [open, part, close] })
    expect((await l.until((e) => e.type === "trade.closed")).data).toMatchObject({ net: "94", currency: "USD" })
    o = await a.get(`/accounts/${ea.accountId}/overview`)
    expect([o.net, o.closedCount]).toEqual(["94", 1])
    const trades = (await a.get(`/accounts/${ea.accountId}/trades`)).items
    expect(trades).toHaveLength(1)
    expect(trades[0]).toMatchObject({ state: "closed", net: "94", lot: "1" })
    const d = await a.get(`/trades/${trades[0].id}`)
    expect(d.deals).toHaveLength(3)
    // SL awal 1.098 tetap menjadi acuan walau SL digeser.
    expect((await a.get(`/trades/${trades[0].id}/extras`)).initialSl).toBe("1.098")
    expect((await a.get(`/accounts/${ea.accountId}/positions`)).items).toHaveLength(0)

    await new Promise((r) => setTimeout(r, 200))
    const seqs = l.events.filter((e) => e.seq).map((e) => e.seq)
    expect(seqs).toEqual(seqs.map((_, i) => cursor + 1 + i))
    expect(l.events.filter((e) => e.type === "position.updated")).toHaveLength(1)
    expect(l.events.filter((e) => e.type === "trade.closed")).toHaveLength(1)

    // Cursor yang sudah dibersihkan meminta klien membaca ulang snapshot.
    await t.db.asSystem((tx) => tx.outbox_events.deleteMany({ where: { account_id: ea.accountId, seq: { lt: cursor + 2 } } }))
    ws.send(JSON.stringify({ type: "subscribe", accountId: ea.accountId, afterSeq: 0 }))
    expect((await l.until((e) => e.type === "resync.required")).data.reason).toBe("cursor_expired")
    ws.close()
  })

  it("contoh B: pembalikan netting tersimpan sebagai dua alokasi dari satu deal", async () => {
    const a = await t.signup("balik")
    const ea = await t.terminal(a, { mode: "netting" })
    await ea.push({ deals: [deal({ positionRef: "601", at: ago(30) }), deal({ positionRef: "601", at: ago(10), entry: "INOUT", kind: "sell", side: "sell", volume: "1.40", profit: "30", commission: "-7" })], snapshots: [ea.snapshot("1023")] })
    const trades = (await a.get(`/accounts/${ea.accountId}/trades`)).items
    expect(trades.map((x: any) => [x.side, x.state, x.commission, x.net]).sort()).toEqual([["buy", "closed", "-5", "25"], ["sell", "open", "-2", "-2"]])
    expect((await a.get(`/accounts/${ea.accountId}/overview`)).net).toBe("23")
  })

  it("contoh C: close-by hedging menjaga hasil tiap sisi", async () => {
    const a = await t.signup("closeby")
    const ea = await t.terminal(a)
    await ea.push({ deals: [
      deal({ positionRef: "701", at: ago(30) }), deal({ positionRef: "702", at: ago(20), kind: "sell", side: "sell" }),
      deal({ positionRef: "701", at: ago(5), kind: "sell", side: "sell", entry: "OUT_BY", profit: "12.5" }), deal({ positionRef: "702", at: ago(5), entry: "OUT_BY", profit: "0", commission: "-1" }),
    ] })
    const nets = (await a.get(`/accounts/${ea.accountId}/trades`)).items.map((x: any) => [x.side, x.state, x.net]).sort()
    expect(nets).toEqual([["buy", "closed", "12.5"], ["sell", "closed", "-1"]])
  })

  it("koreksi broker memecah trade: jurnal dipindah bila pasti, diminta pilih bila tidak", async () => {
    const a = await t.signup("koreksi")
    const ea = await t.terminal(a)
    // Penutupan tiba lebih dulu daripada pembuka, lalu pembuka menyusul.
    const [open, close] = [deal({ positionRef: "801", at: ago(30) }), deal({ positionRef: "801", at: ago(20), entry: "OUT", kind: "sell", side: "sell", profit: "10" })]
    await ea.push({ deals: [close] })
    let [x] = (await a.get(`/accounts/${ea.accountId}/trades`)).items
    expect(x.state).toBe("review")
    await a.ok("PUT", `/trades/${x.id}/journal`, { revision: 0, content: { lesson: "sabar", tags: ["A"], reviewed: true } })
    await ea.push({ deals: [open] })
    ;[x] = (await a.get(`/accounts/${ea.accountId}/trades`)).items
    expect([x.state, (await a.get(`/trades/${x.id}/journal`)).lesson, (await a.get(`/trades/${x.id}/journal`)).tags]).toEqual(["closed", "sabar", ["A"]])

    // Nominal dikoreksi pada tiket yang sama: revisi lama tersimpan.
    await ea.push({ deals: [{ ...close, profit: "12", revision: 1 }] })
    expect((await a.get(`/trades/${x.id}`)).deals.find((d: any) => d.ticket === close.ticket)).toMatchObject({ profit: "12", revision: 2 })
    expect(await t.db.asSystem((tx) => tx.source_revisions.count({ where: { account_id: ea.accountId } }))).toBe(1)

    // Pembuka dibatalkan dan penutup dipecah ke dua posisi lain: tidak ada pewaris yang pasti.
    await ea.push({ removedDealTickets: [open.ticket, close.ticket], deals: [deal({ positionRef: "802", at: ago(3) }), deal({ positionRef: "803", at: ago(2) })] })
    const { items } = await a.get("/journals/unlinked")
    expect(items).toHaveLength(1)
    expect(items[0].lesson).toBe("sabar")
    const target = (await a.get(`/accounts/${ea.accountId}/trades`)).items[0].id
    await a.post(`/journals/${items[0].id}/link`, { tradeId: target })
    expect((await a.get(`/trades/${target}/journal`)).lesson).toBe("sabar")
  })

  it("offset broker tidak diketahui menahan tanggal sampai dipetakan", async () => {
    const a = await t.signup("offset")
    const ea = await t.terminal(a)
    const strip = ({ offsetMin: _, ...d }: any) => d
    await ea.push({ deals: exampleA("901").map(strip) })
    let d = await a.get(`/accounts/${ea.accountId}/details`)
    expect([d.attention.uncertainDates, d.attention.reviewTrades]).toEqual([3, 1])
    expect((await a.get(`/accounts/${ea.accountId}/calendar?${range(ago(1500))}`)).items.every((x: any) => x.count === 0)).toBe(true)
    await a.ok("PUT", `/accounts/${ea.accountId}/broker-time`, { rule: { type: "fixed", offset: 120 } })
    await t.settle()
    d = await a.get(`/accounts/${ea.accountId}/details`)
    expect(d.attention).toMatchObject({ uncertainDates: 0, reviewTrades: 0 })
    expect(d.booked.total).toBe("94")

    // Offset dari terminal tetap dipakai ketika deal yang sama datang lagi tanpa offset.
    const known = deal({ positionRef: "902", at: ago(8) })
    await t.db.asSystem((tx) => tx.trading_accounts.update({ where: { id: ea.accountId }, data: { offset_rules: t.db.Prisma.DbNull } }))
    await ea.push({ deals: [known] })
    await ea.push({ deals: [{ ...strip(known), commission: "-1" }] })
    expect((await a.get(`/accounts/${ea.accountId}/details`)).attention.uncertainDates).toBe(0)
  })
})

describe("pemulihan", () => {
  it("TL-08 dan TL-15: satu pesan putus, satu pesan pulih, impor ulang, jurnal utuh", async () => {
    const a = await t.signup("pulih")
    const ea = await t.terminal(a)
    await ea.heartbeat()
    await ea.push(ea.history({ lastChunk: true, deals: exampleA(), snapshots: [ea.snapshot("1094")] }))
    expect((await a.get(`/accounts/${ea.accountId}/overview`)).status).toBe("online")
    const [x] = (await a.get(`/accounts/${ea.accountId}/trades`)).items
    await a.ok("PUT", `/trades/${x.id}/journal`, { revision: 0, content: { lesson: "tetap ada", reviewed: true } })

    await t.db.asSystem((tx) => tx.broker_connections.updateMany({ where: { account_id: ea.accountId }, data: { last_seen: new Date(Date.now() - 61_000) } }))
    await t.worker.detectOffline()
    await t.worker.detectOffline()
    const kinds = async () => (await a.get("/notifications")).items.map((n: any) => n.kind).filter((k: string) => k.startsWith("connection"))
    expect(await kinds()).toEqual(["connection_lost"])
    expect((await a.get(`/accounts/${ea.accountId}/overview`)).status).toBe("offline")

    const hb = (await ea.heartbeat()).body
    expect(hb.command).toBe("resync")
    expect(+new Date(hb.from)).toBeLessThan(Date.now() - 9 * 60_000)
    expect((await a.get(`/accounts/${ea.accountId}/sync`)).status).toBe("importing")
    const late = [deal({ positionRef: "950", at: ago(5) }), deal({ positionRef: "950", at: ago(3), entry: "OUT", kind: "sell", side: "sell", profit: "6" })]
    await ea.push({ stream: "history", rangeFrom: hb.from, rangeTo: hb.to, lastChunk: true, deals: late, snapshots: [ea.snapshot("1100")] })
    await ea.heartbeat()
    expect((await a.get(`/accounts/${ea.accountId}/sync`)).status).toBe("online")
    expect(await kinds()).toEqual(["connection_restored", "connection_lost"])
    expect((await a.get(`/trades/${x.id}/journal`)).lesson).toBe("tetap ada")
    expect((await a.get(`/accounts/${ea.accountId}/overview`)).net).toBe("100")
  })

  it("batch rusak dicoba lima kali, masuk antrean gagal, dan checkpoint tidak maju", async () => {
    const a = await t.signup("gagal")
    const ea = await t.terminal(a)
    const orig = console.error; console.error = () => {}
    await ea.send({ deals: [deal({ positionRef: "11" })] })
    await t.db.asSystem((tx) => tx.ingest_batches.updateMany({ where: { rel_connection_id: { rel_broker_id: { account_id: ea.accountId } } }, data: { checksum: "x" } }))
    const broken = await t.db.asSystem((tx) => tx.ingest_batches.findFirstOrThrow({ where: { checksum: "x" } }))
    await t.db.asSystem((tx) => tx.ingest_batches.update({ where: { id: broken.id }, data: { body: { stream: "live", observedAt: new Date().toISOString(), deals: [{ ticket: "1", kind: "buy", brokerTimeMs: "bukan-angka" }] } } }))
    for (let i = 0; i < 5; i++) {
      await t.settle()
      await t.db.asSystem((tx) => tx.$executeRaw`update ingest_batches set updated_at = now() - interval '1 hour' where id = ${broken.id}::uuid`)
    }
    console.error = orig
    const job = await t.db.asSystem((tx) => tx.jobs.findFirstOrThrow({ where: { kind: "ingest_retry", params: { path: ["batchId"], equals: broken.id } } }))
    expect(job.state).toBe("failed")
    expect((await a.get(`/accounts/${ea.accountId}/sync`)).status).toBe("review")
    await ea.push(ea.history({ lastChunk: true }))
    expect(await t.db.asSystem((tx) => tx.synchronization_checkpoints.count({ where: { stream: "history", rel_connection_id: { rel_broker_id: { account_id: ea.accountId } } } }))).toBe(0)
  })
})

describe("modal dan risiko", () => {
  it("TL-10: deposit dan penarikan tidak menjadi profit", async () => {
    const a = await t.signup("modal")
    const ea = await t.terminal(a)
    const flows = [balance("1000", "Deposit awal", ago(3000)), balance("500", "Deposit", ago(100)), balance("-100", "Withdrawal", ago(5))]
    await ea.push(ea.history({ lastChunk: true, deals: [...flows, ...exampleA()], snapshots: [ea.snapshot("1494", "-20")] }))
    const o = await a.get(`/accounts/${ea.accountId}/overview`)
    expect([o.balance, o.equity, o.floating, o.net, o.closedCount]).toEqual(["1494", "1474", "-20", "94", 1])
    const m = (await a.get(`/accounts/${ea.accountId}/analytics`)).metrics
    expect([m.stats.wins, m.stats.count, m.booked]).toEqual([1, 1, "94"])
    expect((await a.get(`/accounts/${ea.accountId}/flows`)).items.map((f: any) => [f.kind, f.state])).toEqual([["withdrawal", "confirmed"], ["deposit", "confirmed"], ["deposit", "confirmed"]])
  })

  it("TL-19: turun 3% memicu satu peringatan 100%", async () => {
    const a = await t.signup("risiko")
    const ea = await t.terminal(a)
    const rule = { basis: "equity", timezone: "Asia/Jakarta", dailyPct: "3", weeklyPct: "50", maxDdPct: "50", maxTrades: 99, resetTime: "00:00" }
    await a.ok("PUT", `/accounts/${ea.accountId}/risk`, rule)
    await ea.push({ snapshots: [ea.snapshot("10000", "0", new Date(Date.now() - 2000))] })
    await ea.push({ snapshots: [ea.snapshot("10000", "-300", new Date(Date.now() - 1000))] })
    await ea.push({ snapshots: [ea.snapshot("10000", "-301")] })
    const v = (await a.get(`/accounts/${ea.accountId}/violations`)).items
    expect(v).toHaveLength(1)
    expect(v[0]).toMatchObject({ ruleKey: "daily_loss", threshold: "100", observed: "3" })
    expect((await a.get("/notifications")).items.filter((n: any) => n.kind === "risk_warning")).toHaveLength(1)
    expect((await a.get(`/accounts/${ea.accountId}/risk/usage`)).day.pct).toBe("3.01")
  })
})
