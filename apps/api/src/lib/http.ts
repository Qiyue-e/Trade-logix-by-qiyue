import { randomUUID } from "node:crypto"
import {
  applyDecorators, Catch, HttpCode, HttpException, Injectable, RequestMapping, RequestMethod, SetMetadata,
  type ArgumentsHost, type CallHandler, type CanActivate, type ExceptionFilter, type ExecutionContext, type NestInterceptor,
} from "@nestjs/common"
import { explain, operations, type Operation } from "@tradelogix/contracts"
import { Prisma, asOwner, canonical, cfg, hashToken, isUniqueViolation, safeEqual, sha256 } from "@tradelogix/db"
import type { Request, Response } from "express"
import { Observable, from } from "rxjs"
import type { ZodType } from "zod"
import { authenticateConnector, authenticateSession, csrfFor, sessionCookies, type ConnectorCtx, type SessionCtx } from "./auth.ts"
import { limit } from "./limits.ts"

const STATUS: Record<number, [string, string]> = {
  400: ["INVALID_FORMAT", "Format permintaan salah"], 401: ["UNAUTHENTICATED", "Sesi tidak valid"], 403: ["FORBIDDEN", "Izin tidak cukup"], 404: ["NOT_FOUND", "Objek tidak ditemukan"],
  409: ["CONFLICT", "Versi atau kunci bertentangan"], 413: ["TOO_LARGE", "Data terlalu besar"], 422: ["VALIDATION_ERROR", "Nilai tidak memenuhi aturan"], 429: ["RATE_LIMIT", "Kuota terlampaui"], 503: ["RETRY_LATER", "Coba kembali nanti"],
}
export class ApiError extends Error {
  constructor(readonly status: number, readonly code = STATUS[status][0], message = STATUS[status][1], readonly retryAfter?: number) { super(message) }
}
export const notFound = () => new ApiError(404)
export const invalid = (message: string, code?: string) => new ApiError(422, code ?? "VALIDATION_ERROR", message)
export const conflict = (code: string, message: string) => new ApiError(409, code, message)

export type Req = Omit<Request, "query"> & { requestId: string; rawBody?: Buffer; query: any; session: SessionCtx; userId: string; connector: ConnectorCtx; q: any }

type Rule = {
  id: string; security: Operation["security"]; idempotent: boolean; mutates: boolean
  op?: Operation; schema?: ZodType; restricted?: boolean; recent?: boolean; secret?: boolean
}
type Extra = Pick<Rule, "restricted" | "recent" | "secret">
const META = "tl:rule"
const METHODS = { get: RequestMethod.GET, post: RequestMethod.POST, put: RequestMethod.PUT, patch: RequestMethod.PATCH, delete: RequestMethod.DELETE }

/**
 * Rute dari kontrak OpenAPI: metode, alamat, status, hak akses, dan validasi berasal dari openapi.json.
 * restricted = boleh dipakai sebelum faktor kedua, recent = butuh autentikasi ulang, secret = respons tidak disimpan untuk idempotensi.
 */
export function Op(id: string, extra: Extra = {}) {
  const op = operations[id]
  if (!op) throw new Error(`Operasi ${id} tidak ada di kontrak`)
  const rule: Rule = { id, op, security: op.security, idempotent: op.idempotent && op.security === "session" && !extra.secret, mutates: op.method !== "get", ...extra }
  return applyDecorators(RequestMapping({ path: op.path, method: METHODS[op.method] }), HttpCode(op.status), SetMetadata(META, rule))
}
/** Rute tambahan di luar kontrak 1.0, didokumentasikan di docs/api-tambahan.md. */
export function Ext(method: keyof typeof METHODS, path: string, o: Extra & { schema?: ZodType; status?: number; security?: Operation["security"] } = {}) {
  const { schema, status = 200, security = "session", ...extra } = o
  return applyDecorators(RequestMapping({ path, method: METHODS[method] }), HttpCode(status), SetMetadata(META, { id: `${method} ${path}`, schema, security, idempotent: false, mutates: method !== "get", ...extra } satisfies Rule))
}
const ruleOf = (c: ExecutionContext): Rule => Reflect.getMetadata(META, c.getHandler())

/** Tolak bawaan: rute tanpa aturan tidak dapat dipanggil. */
@Injectable()
export class ContractGuard implements CanActivate {
  async canActivate(c: ExecutionContext): Promise<boolean> {
    const req = c.switchToHttp().getRequest<Req>()
    const res = c.switchToHttp().getResponse<Response>()
    const rule = ruleOf(c)
    if (!rule) throw notFound()
    const ip = req.ip ?? "?"

    if (rule.security === "session") {
      const s = await authenticateSession(req.headers.cookie)
      if (!s) throw new ApiError(401)
      req.session = s.session
      req.userId = s.session.userId
      if (s.refreshed) res.append("Set-Cookie", sessionCookies(s.session.id, s.refreshed))
      if (s.session.restricted && !rule.restricted) throw new ApiError(401, "MFA_REQUIRED", "Selesaikan verifikasi dua langkah")
      if (rule.mutates) {
        checkOrigin(req)
        if (!safeEqual(String(req.headers["x-csrf-token"] ?? ""), csrfFor(s.session.id))) throw new ApiError(403, "CSRF_FAILED", "Token formulir tidak cocok. Muat ulang halaman.")
      }
      if (rule.recent && Date.now() - +s.session.authenticatedAt > 10 * 60_000) throw new ApiError(403, "REAUTH_REQUIRED", "Masukkan kata sandi lagi untuk melanjutkan")
      limit(`${rule.mutates ? "write" : "read"}:${s.session.id}`, 120, 60)
    } else if (rule.security === "connector") {
      req.connector = await authenticateConnector(req.headers.authorization)
      if (rule.id === "tl028") limit(`batch:${req.connector.connectionId}`, 300, 60)
    } else if (rule.security === "public") {
      if (rule.mutates && req.headers.cookie && req.headers.origin) checkOrigin(req)
      limit(`public:${rule.id}:${ip}`, rule.id === "tl022" ? 5 : rule.mutates ? 20 : 60, 60)
    }

    if (rule.op) {
      if (!rule.op.params(req.params)) throw notFound()
      // Express 5 menghitung ulang req.query pada setiap akses, jadi hasil koersi disimpan di q.
      req.q = { ...(req.query as object) }
      if (!rule.op.query(req.q)) throw new ApiError(400, undefined, explain(rule.op.query))
      if (rule.op.body && !rule.op.body(req.body)) throw new ApiError(400, undefined, explain(rule.op.body))
      if (rule.op.idempotent && !req.headers["idempotency-key"]) throw new ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "Header Idempotency-Key wajib diisi")
    } else {
      req.q = req.query
      const bad = Object.entries(req.params).some(([k, v]) => /id$/i.test(k) && !/^[0-9a-f-]{36}$/i.test(String(v)))
      if (bad) throw notFound()
      if (rule.schema) {
        const r = rule.schema.safeParse(rule.mutates ? req.body : req.query)
        if (!r.success) throw new ApiError(400, undefined, r.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; "))
        if (rule.mutates) req.body = r.data
        else req.q = r.data
      }
    }
    return true
  }
}

function checkOrigin(req: Req) {
  const origin = req.headers.origin
  if (origin && !cfg.origins.includes(origin)) throw new ApiError(403, "ORIGIN_REJECTED", "Asal permintaan tidak diizinkan")
}

/** Simpan hasil POST 24 jam. Kunci sama dengan isi sama memutar ulang respons, isi berbeda ditolak. */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  intercept(c: ExecutionContext, next: CallHandler): Observable<unknown> {
    const rule = ruleOf(c)
    if (!rule?.idempotent) return next.handle()
    return from(this.run(c.switchToHttp().getRequest<Req>(), next))
  }
  private async run(req: Req, next: CallHandler): Promise<unknown> {
    const where = { owner_id: req.userId, endpoint: `${req.method} ${req.path}`, key_hash: hashToken(String(req.headers["idempotency-key"])) }
    const body_hash = sha256(canonical(req.body ?? null))
    const created = await asOwner(req.userId, async (tx) => {
      await tx.idempotency_records.deleteMany({ where: { ...where, expires_at: { lt: new Date() } } })
      return (await tx.idempotency_records.createMany({ data: [{ ...where, body_hash, response: { pending: true }, expires_at: new Date(Date.now() + 86_400_000) }], skipDuplicates: true })).count
    })
    if (!created) {
      const old = await asOwner(req.userId, (tx) => tx.idempotency_records.findUnique({ where: { owner_id_endpoint_key_hash: where } }))
      const saved = old?.response as { pending?: boolean; body?: unknown } | undefined
      if (!old || old.body_hash !== body_hash) throw conflict("IDEMPOTENCY_CONFLICT", "Kunci yang sama sudah dipakai untuk isi berbeda")
      if (saved!.pending) throw conflict("IN_PROGRESS", "Permintaan yang sama sedang diproses")
      return saved!.body
    }
    try {
      const body = await new Promise((ok, no) => next.handle().subscribe({ next: ok, error: no }))
      await asOwner(req.userId, (tx) => tx.idempotency_records.update({ where: { owner_id_endpoint_key_hash: where }, data: { response: { body } as any } }))
      return body
    } catch (e) {
      await asOwner(req.userId, (tx) => tx.idempotency_records.deleteMany({ where }))
      throw e
    }
  }
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(e: any, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<Req>()
    const res = host.switchToHttp().getResponse<Response>()
    let err: ApiError
    if (e instanceof ApiError) err = e
    else if (e?.type === "entity.too.large") err = new ApiError(413)
    else if (e?.type?.startsWith?.("entity.") || e instanceof SyntaxError) err = new ApiError(400)
    else if (e instanceof HttpException) err = new ApiError(STATUS[e.getStatus()] ? e.getStatus() : 400)
    else if (isUniqueViolation(e)) err = conflict("ALREADY_EXISTS", "Data dengan identitas yang sama sudah ada")
    else if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") err = notFound()
    else {
      // Nama galat saja yang dicatat; pesan basis data dapat memuat nilai pengguna.
      console.error(JSON.stringify({ level: "error", event: "unhandled", requestId: req.requestId, path: req.route?.path, error: e?.name ?? "unknown", code: e?.code }))
      if (cfg.env !== "production") console.error(e)
      err = new ApiError(503)
    }
    if (res.headersSent) return
    if (err.retryAfter) res.setHeader("Retry-After", String(err.retryAfter))
    res.status(err.status).json({ code: err.code, message: err.message, requestId: req.requestId ?? randomUUID() })
  }
}
