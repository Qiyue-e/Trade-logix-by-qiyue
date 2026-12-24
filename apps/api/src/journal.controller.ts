import { randomUUID } from "node:crypto"
import { Controller, Req as R, Res } from "@nestjs/common"
import { D, actualR, disciplineScore, isZone, planRatio, snapshotPage, snapshotPath, str, tradingViewSnapshot } from "@tradelogix/domain"
import { Prisma, asOwner, audit, cfg, emit, safeEqual, sign, storage, type Tx } from "@tradelogix/db"
import type { Response } from "express"
import sharp from "sharp"
import { z } from "zod"
import { filterOf } from "./accounts.controller.ts"
import { ApiError, Ext, Op, conflict, invalid, notFound, type Req } from "./lib/http.ts"
import { limit } from "./lib/limits.ts"
import { before, dealOut, decodeCursor, iso, journalInclude, journalOut, ownAccount, page, tradeOut } from "./lib/map.ts"
import { effectiveLimits } from "./lib/plan.ts"

const pid = (r: Req) => String(r.params.id)
const ownTrade = async (tx: Tx, userId: string, id: string) => {
  const t = await tx.trades.findFirst({ where: { id, deleted_at: null, rel_account_id: { owner_id: userId } }, include: { rel_account_id: true } })
  if (!t) throw notFound()
  return t
}
const IMAGE = ["image/jpeg", "image/png", "image/webp"]
const IMAGE_MAX = 5 * 1024 * 1024
const CSV_MAX = 10 * 1024 * 1024

/** Gambar didekode lalu diterbitkan ulang: isi yang bukan gambar gagal di sini dan EXIF tidak terbawa. */
async function cleanImage(body: Buffer): Promise<Buffer> {
  const img = sharp(body, { limitInputPixels: 40_000_000, failOn: "error" })
  const meta = await img.metadata()
  if (!["jpeg", "png", "webp"].includes(meta.format ?? "")) throw new Error("format")
  return img.rotate().resize({ width: 2560, height: 2560, fit: "inside", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer()
}
async function imageRoom(tx: Tx, userId: string, bytes: number) {
  const [{ used }] = await tx.$queryRaw<{ used: number }[]>`select coalesce(sum(s.bytes), 0)::float8 used from trade_screenshots s join trade_journals j on j.id = s.journal_id where j.owner_id = ${userId}::uuid`
  if (used + bytes > (await effectiveLimits(tx, userId)).imageBytes) throw new ApiError(403, "QUOTA_EXCEEDED", "Ruang gambar paket ini sudah penuh")
}
async function imageSlot(tx: Tx, journalId: string) {
  if ((await tx.trade_screenshots.count({ where: { journal_id: journalId } })) >= 10) throw invalid("Maksimal 10 gambar per jurnal", "TOO_MANY_IMAGES")
}
/** Unduh dengan batas ukuran yang ditegakkan saat membaca, bukan dari header saja. */
async function download(url: string, max: number): Promise<Buffer | null> {
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000) })
  if (res.status === 403 || res.status === 404) return null
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
  const parts: Uint8Array[] = []
  let size = 0
  for await (const part of res.body) { size += part.length; if (size > max) throw new ApiError(413, undefined, "Gambar TradingView terlalu besar"); parts.push(part) }
  return Buffer.concat(parts)
}

function manualData(b: any) {
  const [openedAt, closedAt] = [new Date(b.openedAt), b.closedAt ? new Date(b.closedAt) : null]
  if (!b.closedAt !== !b.exitPrice) throw invalid("Harga keluar dan waktu keluar harus diisi bersama")
  if (closedAt && closedAt < openedAt) throw invalid("Waktu keluar tidak boleh sebelum waktu masuk")
  return {
    symbol: b.symbol.trim().toUpperCase(), side: b.side, total_lots: b.lot, open_lots: closedAt ? 0 : b.lot, entry_price: b.entryPrice, exit_price: b.exitPrice ?? null, opened_at: openedAt, closed_at: closedAt,
    duration_ms: closedAt ? BigInt(+closedAt - +openedAt) : null, gross: b.gross, commission: b.commission, swap: b.swap, fee: b.fee, net: str(D(b.gross).plus(D(b.commission)).plus(D(b.swap)).plus(D(b.fee))), state: closedAt ? "closed" : "open",
  }
}

@Controller()
export class JournalController {
  @Op("tl036")
  detail(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const t = await ownTrade(tx, r.userId, pid(r))
      const al = await tx.trade_allocations.findMany({ where: { trade_id: t.id }, include: { rel_deal_id: true } })
      const deals = [...new Map(al.map((a) => [a.deal_id, a.rel_deal_id])).values()].sort((a, b) => Number(a.broker_time_ms - b.broker_time_ms)).slice(0, 100)
      const j = await tx.trade_journals.findUnique({ where: { trade_id: t.id }, include: journalInclude })
      return { trade: tradeOut(t), deals: deals.map(dealOut), ...(j ? { journal: journalOut(j) } : {}) }
    })
  }

  @Ext("get", "trades/:id/extras")
  extras(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const t = await ownTrade(tx, r.userId, pid(r))
      const j = await tx.trade_journals.findUnique({ where: { trade_id: t.id }, include: { inv_trade_screenshots_journal_id: { orderBy: { created_at: "asc" } }, inv_journal_revisions_journal_id: { orderBy: { revision: "desc" }, take: 50 } } })
      const al = await tx.trade_allocations.findMany({ where: { trade_id: t.id }, include: { rel_deal_id: { select: { ticket: true, revision: true } } } })
      const [ratio, rr] = [planRatio({ risk: t.risk_amount, reward: t.reward_amount }), actualR({ net: t.net, risk: t.risk_amount })]
      return {
        currency: t.rel_account_id.currency, alias: t.rel_account_id.alias, openLots: str(t.open_lots), initialSl: t.initial_sl && str(t.initial_sl), initialTp: t.initial_tp && str(t.initial_tp), risk: t.risk_amount && str(t.risk_amount), reward: t.reward_amount && str(t.reward_amount),
        planRatio: ratio?.toDecimalPlaces(2).toFixed() ?? null, actualR: t.closed_at && rr ? rr.toDecimalPlaces(2).toFixed() : null, durationMs: t.duration_ms === null ? null : Number(t.duration_ms), reviewReasons: t.review_reasons ?? [],
        discipline: disciplineScore(j?.checklist as any),
        allocations: al.map((a) => ({ ticket: a.rel_deal_id.ticket, dealRevision: a.rel_deal_id.revision, leg: a.leg, volume: str(a.volume), gross: str(a.gross), commission: str(a.commission), swap: str(a.swap), fee: str(a.fee), basis: a.basis })),
        screenshots: (j?.inv_trade_screenshots_journal_id ?? []).map((s) => ({ id: s.id, phase: s.phase, state: s.state, url: `/v1/screenshots/${s.id}/content`, source: s.source_url })),
        revisions: (j?.inv_journal_revisions_journal_id ?? []).map((v) => ({ revision: v.revision, at: iso(v.created_at), content: v.content })),
      }
    })
  }

  @Op("tl037")
  create(@R() r: Req) {
    const data = manualData(r.body)
    return asOwner(r.userId, async (tx) => {
      const a = await ownAccount(tx, r.userId, String(r.params.accountId))
      if (a.source !== "manual") throw invalid("Trade manual hanya dapat ditambahkan ke akun manual", "NOT_MANUAL")
      const t = await tx.trades.create({ data: { account_id: a.id, source: "manual", episode_key: `manual:${randomUUID()}`, revision: 1, ...data } })
      if (t.closed_at) await emit(tx, a.id, "trade.closed", { tradeId: t.id, net: str(t.net), currency: a.currency })
      return tradeOut(t)
    })
  }

  @Op("tl038")
  update(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const t = await ownTrade(tx, r.userId, pid(r))
      if (t.source !== "manual") throw new ApiError(403, "BROKER_DATA_LOCKED", "Data broker tidak dapat diubah")
      return tradeOut(await tx.trades.update({ where: { id: t.id }, data: { ...manualData(r.body), revision: { increment: 1 } } }))
    })
  }

  @Ext("put", "trades/:id/plan", { schema: z.object({ risk: z.string().regex(/^\d{1,16}(\.\d{1,16})?$/).nullable(), reward: z.string().regex(/^\d{1,16}(\.\d{1,16})?$/).nullable() }) })
  plan(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const t = await ownTrade(tx, r.userId, pid(r))
      if (t.source !== "manual") throw new ApiError(403, "BROKER_DATA_LOCKED", "Risiko awal trade broker berasal dari SL pertama")
      await tx.trades.update({ where: { id: t.id }, data: { risk_amount: r.body.risk, reward_amount: r.body.reward } })
      return { message: "Rencana disimpan." }
    })
  }

  @Op("tl039")
  remove(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const t = await ownTrade(tx, r.userId, pid(r))
      if (t.source !== "manual") throw new ApiError(403, "BROKER_DATA_LOCKED", "Data broker tidak dapat dihapus")
      await tx.trades.update({ where: { id: t.id }, data: { deleted_at: new Date(), episode_key: `deleted:${t.id}` } })
      await audit(tx, { actor: r.userId, action: "trade.deleted", type: "trade", key: t.id, requestId: r.requestId })
      return { message: "Trade manual dihapus." }
    })
  }

  @Op("tl040")
  journal(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const t = await ownTrade(tx, r.userId, pid(r))
      const j = await tx.trade_journals.findUnique({ where: { trade_id: t.id }, include: journalInclude })
      if (!j) throw new ApiError(404, "JOURNAL_EMPTY", "Jurnal belum dibuat")
      return journalOut(j)
    })
  }

  @Op("tl041")
  save(@R() r: Req) {
    const { revision, content: c } = r.body
    if (c.reviewed && !c.lesson?.trim() && !c.exitReason?.trim()) throw invalid("Isi pelajaran atau alasan keluar sebelum menandai Diulas", "REVIEW_INCOMPLETE")
    if (Object.values(c.checklist ?? {}).some((v) => v !== null && typeof v !== "boolean")) throw invalid("Checklist hanya menerima ya, tidak, atau kosong")
    return asOwner(r.userId, async (tx) => {
      const t = await ownTrade(tx, r.userId, pid(r))
      if (c.strategyId && !(await tx.strategies.findFirst({ where: { id: c.strategyId } }))) throw invalid("Strategi tidak ditemukan")
      if (c.sessionId && !(await tx.trading_sessions.findFirst({ where: { id: c.sessionId } }))) throw invalid("Sesi tidak ditemukan")
      const emotion = async (label?: string) => (label?.trim() ? (await tx.emotions.upsert({ where: { owner_id_label: { owner_id: r.userId, label: label.trim() } }, create: { owner_id: r.userId, label: label.trim() }, update: {} })).id : null)
      const old = await tx.trade_journals.findUnique({ where: { trade_id: t.id } })
      const data = {
        strategy_id: c.strategyId ?? null, session_id: c.sessionId ?? null, before_emotion_id: await emotion(c.beforeEmotion), after_emotion_id: await emotion(c.afterEmotion), setup: c.setup ?? null, market: c.market ?? null, entry_reason: c.entryReason ?? null, exit_reason: c.exitReason ?? null,
        mistakes: c.mistakes ?? Prisma.DbNull, checklist: c.checklist ?? Prisma.DbNull, notes: c.notes ?? null, lesson: c.lesson ?? null, rating: c.rating ?? null, reviewed_at: c.reviewed ? (old?.reviewed_at ?? new Date()) : null,
      }
      const stale = () => conflict("REVISION_CONFLICT", "Jurnal ini sudah diubah di tempat lain. Bandingkan kedua versi sebelum menyimpan.")
      let journalId = old?.id
      if (!old) {
        if (revision !== 0) throw stale()
        const [created] = await tx.trade_journals.createManyAndReturn({ data: [{ owner_id: r.userId, trade_id: t.id, revision: 1, link_state: "linked", ...data }], skipDuplicates: true })
        if (!created) throw stale()
        journalId = created.id
      } else {
        const { count } = await tx.trade_journals.updateMany({ where: { id: old.id, revision }, data: { ...data, revision: revision + 1 } })
        if (!count) throw stale()
      }
      await tx.trade_tags.deleteMany({ where: { trade_id: t.id } })
      for (const label of new Set<string>((c.tags ?? []).map((x: string) => x.trim()).filter(Boolean))) {
        const tag = await tx.tags.upsert({ where: { owner_id_label: { owner_id: r.userId, label } }, create: { owner_id: r.userId, label, color: "#3B82F6" }, update: {} })
        await tx.trade_tags.create({ data: { trade_id: t.id, tag_id: tag.id } })
      }
      await tx.journal_revisions.create({ data: { journal_id: journalId!, revision: revision + 1, content: c } })
      await emit(tx, t.account_id, "journal.updated", { tradeId: t.id, revision: revision + 1 })
      return journalOut(await tx.trade_journals.findUniqueOrThrow({ where: { id: journalId! }, include: journalInclude }))
    })
  }

  /** Tabel jurnal dengan pencarian, status ulasan, dan tag yang tidak ada pada kontrak daftar trade. */
  @Ext("get", "accounts/:accountId/journal", { schema: z.object({
    from: z.iso.datetime().optional(), to: z.iso.datetime().optional(), symbol: z.string().max(64).optional(), strategyId: z.uuid().optional(), q: z.string().max(100).optional(), tag: z.string().max(100).optional(),
    reviewed: z.enum(["yes", "no"]).optional(), state: z.enum(["open", "partial", "closed", "review"]).optional(), result: z.enum(["win", "loss", "even"]).optional(), ids: z.string().max(4000).optional(), cursor: z.string().optional(), limit: z.coerce.number().int().min(1).max(100).default(50),
  }) })
  list(@R() r: Req) {
    const q = r.q
    const f = filterOf(q)
    return asOwner(r.userId, async (tx) => {
      const a = await ownAccount(tx, r.userId, String(r.params.accountId))
      const like = q.q && { contains: q.q, mode: "insensitive" as const }
      const where: Prisma.tradesWhereInput = { AND: [
        { account_id: a.id, deleted_at: null, symbol: f.symbol, state: q.state, opened_at: { gte: f.from, lt: f.to } },
        q.ids ? { id: { in: q.ids.split(",").filter((x: string) => /^[0-9a-f-]{36}$/.test(x)) } } : {},
        f.strategyId ? { inv_trade_journals_trade_id: { strategy_id: f.strategyId } } : {},
        q.tag ? { inv_trade_tags_trade_id: { some: { rel_tag_id: { label: q.tag } } } } : {},
        q.reviewed === "yes" ? { inv_trade_journals_trade_id: { reviewed_at: { not: null } } } : q.reviewed === "no" ? { OR: [{ inv_trade_journals_trade_id: null }, { inv_trade_journals_trade_id: { reviewed_at: null } }] } : {},
        q.result ? { state: "closed", net: q.result === "win" ? { gt: 0 } : q.result === "loss" ? { lt: 0 } : 0 } : {},
        like ? { OR: [{ symbol: like }, { inv_trade_journals_trade_id: { OR: (["notes", "lesson", "setup", "entry_reason", "exit_reason"] as const).map((k) => ({ [k]: like })) } }, { inv_trade_tags_trade_id: { some: { rel_tag_id: { label: like } } } }] } : {},
      ] }
      const rows = await tx.trades.findMany({ where: { AND: [where, before("opened_at", decodeCursor(q.cursor))] }, orderBy: [{ opened_at: "desc" }, { id: "desc" }], take: q.limit + 1, include: { inv_trade_journals_trade_id: { include: { rel_strategy_id: true } }, inv_trade_tags_trade_id: { include: { rel_tag_id: true } } } })
      const p = page(rows, q.limit, (t) => t.opened_at)
      return {
        currency: a.currency, total: await tx.trades.count({ where }), pageCursor: p.pageCursor ?? null,
        items: p.rows.map((t) => { const j = t.inv_trade_journals_trade_id; return { ...tradeOut(t), reviewed: !!j?.reviewed_at, draft: !!j && !j.reviewed_at, rating: j?.rating ?? null, strategy: j?.rel_strategy_id ? `${j.rel_strategy_id.name} v${j.rel_strategy_id.version}` : null, tags: t.inv_trade_tags_trade_id.map((x) => x.rel_tag_id.label) } }),
      }
    })
  }

  @Ext("get", "journals/unlinked")
  unlinked(@R() r: Req) {
    return asOwner(r.userId, async (tx) => ({
      items: (await tx.trade_journals.findMany({ where: { owner_id: r.userId, link_state: "needs_link" }, include: { inv_journal_revisions_journal_id: { orderBy: { revision: "desc" }, take: 1 } } }))
        .map((j) => ({ id: j.id, lesson: j.lesson, exitReason: j.exit_reason, link: (j.inv_journal_revisions_journal_id[0]?.content as any)?.link ?? null })),
    }))
  }

  @Ext("post", "journals/:id/link", { schema: z.object({ tradeId: z.uuid() }) })
  link(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const j = await tx.trade_journals.findFirst({ where: { id: pid(r), owner_id: r.userId, link_state: "needs_link" }, include: { inv_journal_revisions_journal_id: { orderBy: { revision: "desc" }, take: 1 } } })
      if (!j) throw notFound()
      const t = await ownTrade(tx, r.userId, r.body.tradeId)
      if (await tx.trade_journals.findUnique({ where: { trade_id: t.id } })) throw conflict("JOURNAL_EXISTS", "Transaksi itu sudah memiliki jurnal")
      const revision = j.revision + 1
      await tx.trade_journals.update({ where: { id: j.id }, data: { trade_id: t.id, link_state: "linked", revision } })
      await tx.journal_revisions.create({ data: { journal_id: j.id, revision, content: { ...(j.inv_journal_revisions_journal_id[0]?.content as object), link: { to: t.id, reason: "owner_choice" } } } })
      return { message: "Jurnal ditautkan." }
    })
  }

  // ---- Berkas ---------------------------------------------------------------------------------

  @Op("tl042")
  upload(@R() r: Req) {
    const { mime, bytes, purpose } = r.body
    const image = purpose === "journal"
    if (image ? !IMAGE.includes(mime) : !["text/csv", "application/vnd.ms-excel"].includes(mime)) throw invalid(image ? "Gunakan JPEG, PNG, atau WebP" : "Gunakan berkas CSV", "UNSUPPORTED_TYPE")
    if (bytes > (image ? IMAGE_MAX : CSV_MAX)) throw new ApiError(413)
    return asOwner(r.userId, async (tx) => {
      if (image) await imageRoom(tx, r.userId, bytes)
      const id = randomUUID()
      const expires = new Date(Date.now() + 15 * 60_000)
      await tx.file_uploads.create({ data: { id, owner_id: r.userId, object_key: `uploads/${id}`, kind: purpose, mime, bytes, state: "pending", expires_at: expires } })
      return { id, url: `${cfg.origin}/v1/uploads/${id}/content`, expiresAt: expires.toISOString() }
    })
  }

  @Ext("put", "uploads/:id/content")
  async content(@R() r: Req) {
    const u = await asOwner(r.userId, (tx) => tx.file_uploads.findFirst({ where: { id: pid(r), owner_id: r.userId, state: "pending", expires_at: { gt: new Date() } } }))
    if (!u) throw notFound()
    const body = r.body as Buffer
    if (!Buffer.isBuffer(body) || !body.length) throw new ApiError(400)
    if (body.length > Number(u.bytes)) throw new ApiError(413, undefined, "Ukuran berkas melebihi yang didaftarkan")
    let out = body
    let mime = u.mime
    if (u.kind === "journal") {
      try {
        out = await cleanImage(body)
        mime = "image/webp"
      } catch {
        await asOwner(r.userId, (tx) => tx.file_uploads.update({ where: { id: u.id }, data: { state: "rejected" } }))
        throw invalid("Isi berkas bukan gambar yang valid", "IMAGE_REJECTED")
      }
    } else if (body.includes(0)) throw invalid("Isi berkas bukan CSV", "CSV_REJECTED")
    await storage.put(u.object_key, out)
    await asOwner(r.userId, (tx) => tx.file_uploads.update({ where: { id: u.id }, data: { state: "clean", mime, bytes: out.length, expires_at: new Date(Date.now() + 86_400_000) } }))
    return { state: "clean" }
  }

  @Op("tl043")
  attach(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const j = await tx.trade_journals.findFirst({ where: { id: pid(r), owner_id: r.userId } })
      const u = await tx.file_uploads.findFirst({ where: { id: r.body.uploadId, owner_id: r.userId, kind: "journal" } })
      if (!j || !u) throw notFound()
      if (u.state !== "clean") throw conflict("UPLOAD_NOT_READY", "Gambar belum lulus pemeriksaan atau sudah dipakai")
      await imageSlot(tx, j.id)
      const { count } = await tx.file_uploads.updateMany({ where: { id: u.id, state: "clean" }, data: { state: "attached" } })
      if (!count) throw conflict("UPLOAD_NOT_READY", "Gambar sudah dipakai")
      const s = await tx.trade_screenshots.create({ data: { journal_id: j.id, phase: r.body.phase, object_key: u.object_key, mime: u.mime, bytes: u.bytes, state: "clean" } })
      return { id: s.id, state: s.state }
    })
  }

  /** Salin snapshot TradingView ke penyimpanan privat, supaya gambarnya tetap ada walau tautan aslinya hilang. */
  @Ext("post", "journals/:id/screenshots/tradingview", { status: 201, schema: z.object({ url: z.string().trim().min(1).max(500), phase: z.enum(["before", "after"]) }) })
  async snapshot(@R() r: Req) {
    limit(`snapshot:${r.userId}`, 20, 60)
    const link = tradingViewSnapshot(r.body.url)
    if ("error" in link) throw link.error === "CHART_LINK" ? invalid("Itu tautan chart, bukan snapshot. Di TradingView tekan ikon kamera, lalu pilih Copy link to the chart image.", "CHART_LINK") : invalid("Tautan ini bukan snapshot TradingView. Contohnya https://www.tradingview.com/x/AbCd1234/", "NOT_SNAPSHOT")
    const find = async (tx: Tx) => {
      const j = await tx.trade_journals.findFirst({ where: { id: pid(r), owner_id: r.userId } })
      if (!j) throw notFound()
      await imageSlot(tx, j.id)
      return j
    }
    await asOwner(r.userId, find)
    let raw: Buffer | null
    try { raw = await download(`${cfg.snapshotBase}/${snapshotPath(link.id)}`, 2 * IMAGE_MAX) } catch (e) { throw e instanceof ApiError ? e : new ApiError(503, "SNAPSHOT_UNREACHABLE", "TradingView sedang tidak bisa dihubungi. Coba lagi sebentar.") }
    if (!raw) throw invalid("Snapshot tidak ditemukan di TradingView. Periksa lagi tautannya.", "SNAPSHOT_MISSING")
    const out = await cleanImage(raw).catch(() => { throw invalid("Isi snapshot bukan gambar yang valid", "IMAGE_REJECTED") })
    const object_key = `uploads/${randomUUID()}`
    await storage.put(object_key, out)
    try {
      return await asOwner(r.userId, async (tx) => {
        const j = await find(tx)
        await imageRoom(tx, r.userId, out.length)
        const s = await tx.trade_screenshots.create({ data: { journal_id: j.id, phase: r.body.phase, object_key, mime: "image/webp", bytes: out.length, state: "clean", source_url: snapshotPage(link.id) } })
        return { id: s.id, state: s.state, source: s.source_url }
      })
    } catch (e) { await storage.delete(object_key); throw e }
  }

  @Ext("get", "screenshots/:id/content")
  async image(@R() r: Req, @Res() res: Response) {
    const s = await asOwner(r.userId, (tx) => tx.trade_screenshots.findFirst({ where: { id: pid(r), state: "clean", rel_journal_id: { owner_id: r.userId } } }))
    if (!s) throw notFound()
    res.set({ "Content-Type": s.mime, "Cache-Control": "private, max-age=3600", "Content-Disposition": "inline" }).send(await storage.get(s.object_key))
  }

  @Op("tl044")
  async removeImage(@R() r: Req) {
    const key = await asOwner(r.userId, async (tx) => {
      const s = await tx.trade_screenshots.findFirst({ where: { id: pid(r), rel_journal_id: { owner_id: r.userId } } })
      if (!s) throw notFound()
      await tx.trade_screenshots.delete({ where: { id: s.id } })
      await tx.file_uploads.deleteMany({ where: { object_key: s.object_key } })
      return s.object_key
    })
    await storage.delete(key)
    return { message: "Gambar dihapus." }
  }

  @Ext("get", "files/:id")
  async file(@R() r: Req, @Res() res: Response) {
    const { exp, sig } = r.query
    if (typeof exp !== "string" || typeof sig !== "string" || !safeEqual(sig, sign(`file:${pid(r)}:${exp}`)) || Number(exp) < Date.now()) throw new ApiError(403, "LINK_EXPIRED", "Tautan unduhan sudah kedaluwarsa. Buka lagi dari halaman Laporan.")
    const j = await asOwner(r.userId, (tx) => tx.jobs.findFirst({ where: { id: pid(r), owner_id: r.userId, state: "done", expires_at: { gt: new Date() } } }))
    if (!j?.object_key || j.kind === "import") throw notFound()
    const ext = j.object_key.split(".").pop()!
    const type: Record<string, string> = { csv: "text/csv; charset=utf-8", json: "application/json", pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
    res.set({ "Content-Type": type[ext], "Content-Disposition": `attachment; filename="tradelogix-${j.created_at.toISOString().slice(0, 10)}.${ext}"`, "Cache-Control": "private, no-store" }).send(await storage.get(j.object_key))
  }

  // ---- Psikologi, sesi, strategi --------------------------------------------------------------

  @Op("tl045")
  reflect(@R() r: Req) {
    const b = r.body
    return asOwner(r.userId, async (tx) => {
      const day = new Date(`${b.day}T00:00:00Z`)
      const data = { mood: b.mood, habits: b.habits, after: b.notes ?? null }
      const x = await tx.daily_reflections.upsert({ where: { owner_id_day: { owner_id: r.userId, day } }, create: { owner_id: r.userId, day, ...data }, update: data })
      return { id: x.id }
    })
  }

  @Ext("get", "reflections", { schema: z.object({ from: z.iso.date(), to: z.iso.date() }) })
  reflections(@R() r: Req) {
    return asOwner(r.userId, async (tx) => ({
      items: (await tx.daily_reflections.findMany({ where: { owner_id: r.userId, day: { gte: new Date(r.q.from), lte: new Date(r.q.to) } }, orderBy: { day: "desc" }, take: 100 }))
        .map((x) => ({ id: x.id, day: x.day.toISOString().slice(0, 10), mood: x.mood, habits: x.habits, notes: x.after, discipline: disciplineScore(x.habits as any) })),
    }))
  }

  @Ext("get", "trading-sessions")
  sessions(@R() r: Req) {
    return asOwner(r.userId, async (tx) => ({ items: (await tx.trading_sessions.findMany({ where: { owner_id: r.userId }, orderBy: { priority: "asc" } })).map((s) => ({ id: s.id, name: s.name, timezone: s.timezone, startMin: s.start_min, endMin: s.end_min, priority: s.priority })) }))
  }

  @Ext("post", "trading-sessions", { status: 201, schema: z.object({ name: z.string().trim().min(1).max(60), timezone: z.string(), startMin: z.number().int().min(0).max(1439), endMin: z.number().int().min(0).max(1439), priority: z.number().int().min(1).max(99) }) })
  addSession(@R() r: Req) {
    const b = r.body
    if (!isZone(b.timezone)) throw invalid("Zona waktu tidak dikenal", "INVALID_TIMEZONE")
    const data = { timezone: b.timezone, start_min: b.startMin, end_min: b.endMin, priority: b.priority }
    return asOwner(r.userId, async (tx) => ({ id: (await tx.trading_sessions.upsert({ where: { owner_id_name: { owner_id: r.userId, name: b.name } }, create: { owner_id: r.userId, name: b.name, ...data }, update: data })).id }))
  }

  @Ext("delete", "trading-sessions/:id")
  dropSession(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      await tx.trade_journals.updateMany({ where: { owner_id: r.userId, session_id: pid(r) }, data: { session_id: null } })
      if (!(await tx.trading_sessions.deleteMany({ where: { id: pid(r), owner_id: r.userId } })).count) throw notFound()
      return { message: "Sesi dihapus." }
    })
  }

  @Op("tl048")
  strategies(@R() r: Req) {
    return asOwner(r.userId, async (tx) => ({ items: (await tx.strategies.findMany({ where: { owner_id: r.userId, archived_at: null }, orderBy: [{ name: "asc" }, { version: "desc" }], include: rulesOf, take: 100 })).map(strategyOut) }))
  }

  @Ext("get", "strategies/history")
  history(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const rows = await tx.strategies.findMany({ where: { owner_id: r.userId }, orderBy: [{ name: "asc" }, { version: "desc" }], include: { ...rulesOf, _count: { select: { inv_trade_journals_strategy_id: true } } }, take: 500 })
      return { items: rows.map((s) => ({ ...strategyOut(s), archived: !!s.archived_at, createdAt: iso(s.created_at), trades: s._count.inv_trade_journals_strategy_id })) }
    })
  }

  @Op("tl049")
  addStrategy(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const name = r.body.name.trim()
      if (await tx.strategies.findFirst({ where: { owner_id: r.userId, name } })) throw conflict("STRATEGY_EXISTS", "Nama strategi sudah dipakai. Terbitkan versi baru.")
      return publish(tx, r.userId, name, 1, r.body.rules)
    })
  }

  @Op("tl050")
  newVersion(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const s = await tx.strategies.findFirst({ where: { id: pid(r), owner_id: r.userId } })
      if (!s) throw notFound()
      const last = await tx.strategies.findFirstOrThrow({ where: { owner_id: r.userId, name: s.name }, orderBy: { version: "desc" } })
      const next = await publish(tx, r.userId, s.name, last.version + 1, r.body.rules)
      // Versi lama tetap terbaca dan tertaut, hanya tidak ditawarkan untuk pilihan berikutnya.
      await tx.strategies.updateMany({ where: { owner_id: r.userId, name: s.name, id: { not: next.id }, archived_at: null }, data: { archived_at: new Date() } })
      return next
    })
  }

  @Op("tl051")
  archive(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const s = await tx.strategies.findFirst({ where: { id: pid(r), owner_id: r.userId } })
      if (!s) throw notFound()
      await tx.strategies.updateMany({ where: { owner_id: r.userId, name: s.name, archived_at: null }, data: { archived_at: new Date() } })
      return { message: "Strategi diarsipkan. Tautan jurnal lama tetap ada." }
    })
  }
}

const rulesOf = { inv_strategy_rules_strategy_id: { orderBy: [{ section: "asc" }, { ordinal: "asc" }] } } satisfies Prisma.strategiesInclude
const SECTION = /^\[(entry|exit|risk)\]\s*/
type WithRules = Prisma.strategiesGetPayload<{ include: typeof rulesOf }>
const ORDER = ["entry", "exit", "risk"]
const strategyOut = (s: WithRules) => ({
  id: s.id, name: s.name, version: s.version,
  rules: [...s.inv_strategy_rules_strategy_id].sort((a, b) => ORDER.indexOf(a.section) - ORDER.indexOf(b.section) || a.ordinal - b.ordinal).map((x) => `[${x.section}] ${x.text}`),
})
/** Awalan [entry], [exit], atau [risk] menentukan bagian. Tanpa awalan dianggap aturan masuk. */
async function publish(tx: Tx, owner_id: string, name: string, version: number, rules: string[]) {
  const s = await tx.strategies.create({ data: { owner_id, name, version, inv_strategy_rules_strategy_id: { create: rules.map((t) => t.trim()).filter(Boolean).map((t, i) => ({ section: SECTION.exec(t)?.[1] ?? "entry", text: t.replace(SECTION, ""), ordinal: i + 1 })) } }, include: rulesOf })
  return strategyOut(s)
}
