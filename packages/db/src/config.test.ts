import { afterEach, expect, test } from "vitest"
import { lanAddresses } from "../../../scripts/lan.ts"
import { cfg } from "./config.ts"

afterEach(() => { for (const k of ["APP_ENV", "LAN_ORIGINS", "PUBLIC_APP_ORIGIN"]) delete process.env[k] })
test("alamat Wi-Fi hanya diterima di luar produksi", () => {
  Object.assign(process.env, { APP_ENV: "development", PUBLIC_APP_ORIGIN: "http://localhost:3000", LAN_ORIGINS: "http://192.168.1.5:3000" })
  expect(cfg.origins).toEqual(["http://localhost:3000", "http://192.168.1.5:3000"])
  process.env.LAN_ORIGINS = ""
  expect(cfg.origins).toEqual(["http://localhost:3000"])
  Object.assign(process.env, { APP_ENV: "production", PUBLIC_APP_ORIGIN: "https://app.contoh.id", LAN_ORIGINS: "http://192.168.1.5:3000" })
  expect(cfg.origins).toEqual(["https://app.contoh.id"])
})
test("alamat HP mendahulukan Wi-Fi dan melewati adaptor virtual", () => {
  const ip = (address: string, mac: string, internal = false) => [{ address, mac, internal, family: "IPv4" as const, netmask: "", cidr: null }]
  expect(lanAddresses({ "Ethernet 2": ip("192.168.56.1", "0a:00:27:00:00:05"), Ethernet: ip("10.0.0.4", "a0:36:9f:00:00:01"), "Wi-Fi": ip("192.168.1.5", "a0:36:9f:00:00:02"), CloudflareWARP: ip("172.16.0.2", "00:00:00:00:00:00"), lo: ip("127.0.0.1", "00:00:00:00:00:00", true), Seluler: ip("36.70.1.2", "a0:36:9f:00:00:03") })).toEqual(["192.168.1.5", "10.0.0.4"])
})
