import { readFileSync } from "node:fs"
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js"
import formats from "ajv-formats"

const load = (name: string) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), "utf8"))
const openapi = load("openapi.json")

const make = (coerceTypes: boolean) => {
  const ajv = new Ajv2020({ strict: false, allErrors: true, coerceTypes })
  ;(formats as unknown as (a: Ajv2020) => void)(ajv)
  ajv.addFormat("password", true)
  return ajv
}
const strict = make(false)
const coerce = make(true)

export type Operation = {
  id: string
  method: "get" | "post" | "put" | "patch" | "delete"
  /** Rute gaya Express tanpa awalan /v1. */
  path: string
  status: number
  security: "session" | "connector" | "billing" | "public"
  idempotent: boolean
  body?: ValidateFunction
  query: ValidateFunction
  params: ValidateFunction
  response: ValidateFunction
}

function build(): Record<string, Operation> {
  const out: Record<string, Operation> = {}
  for (const [path, methods] of Object.entries<any>(openapi.paths)) {
    for (const [method, op] of Object.entries<any>(methods)) {
      if (!op.responses) continue
      const status = Number(Object.keys(op.responses).find((s) => Number(s) < 300))
      const params = op.parameters ?? []
      const schemaOf = (where: string) => {
        const list = params.filter((p: any) => p.in === where)
        return {
          type: "object",
          properties: Object.fromEntries(list.map((p: any) => [p.name, p.schema])),
          required: list.filter((p: any) => p.required).map((p: any) => p.name),
          additionalProperties: where !== "query" || false,
        }
      }
      const body = op.requestBody?.content?.["application/json"]?.schema
      out[op.operationId] = {
        id: op.operationId,
        method: method as Operation["method"],
        path: path.replace(/\{(\w+)\}/g, ":$1"),
        status,
        security: op.security?.[0] ? (Object.keys(op.security[0])[0] as Operation["security"]) : "public",
        idempotent: params.some((p: any) => p.name === "Idempotency-Key"),
        body: body && strict.compile(body),
        query: coerce.compile(schemaOf("query")),
        params: strict.compile(schemaOf("path")),
        response: strict.compile(op.responses[status].content["application/json"].schema),
      }
    }
  }
  return out
}

export const operations = build()
export const validateEvent = strict.compile(load("events.schema.json"))
export const explain = (v: ValidateFunction): string =>
  (v.errors ?? []).slice(0, 4).map((e) => `${e.instancePath || "/"} ${e.message ?? "tidak valid"}`).join("; ")
