import "reflect-metadata"
import { randomUUID } from "node:crypto"
import type { Server } from "node:http"
import { Module } from "@nestjs/common"
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, NestFactory } from "@nestjs/core"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { cfg } from "@tradelogix/db"
import express, { type NextFunction, type Request, type Response } from "express"
import { AccountsController } from "./accounts.controller.ts"
import { IdentityController } from "./identity.controller.ts"
import { JournalController } from "./journal.controller.ts"
import { ContractGuard, ErrorFilter, IdempotencyInterceptor, type Req } from "./lib/http.ts"
import { startLive } from "./live.ts"
import { OperationsController } from "./operations.controller.ts"

@Module({
  controllers: [IdentityController, AccountsController, JournalController, OperationsController],
  providers: [{ provide: APP_GUARD, useClass: ContractGuard }, { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor }, { provide: APP_FILTER, useClass: ErrorFilter }],
})
class AppModule {}

export async function createApp(port: number) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, logger: ["error", "warn"] })
  app.setGlobalPrefix("v1")
  app.set("trust proxy", process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : "loopback")
  app.disable("x-powered-by")
  app.use((req: Request, res: Response, next: NextFunction) => {
    const r = req as unknown as Req
    r.requestId = randomUUID()
    res.set({ "X-Request-Id": r.requestId, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'", "Referrer-Policy": "no-referrer" })
    next()
  })
  app.use(/^\/v1\/uploads\/[^/]+\/content$/, express.raw({ type: () => true, limit: 10 * 1024 * 1024 }))
  app.use(express.json({ limit: cfg.maxBatchBytes, verify: (req, _res, buf) => { (req as unknown as Req).rawBody = buf } }))
  await app.listen(port, process.env.HOST ?? "0.0.0.0")
  const server = app.getHttpServer() as Server
  const stopLive = await startLive(server)
  return { server, close: async () => { await stopLive(); await app.close() } }
}
