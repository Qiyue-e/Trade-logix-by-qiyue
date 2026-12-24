import { mkdir, writeFile } from "node:fs/promises"
import { cfg } from "./config.ts"

export type Mail = { to: string; subject: string; text: string }

/** Tanpa EMAIL_API_KEY, pesan ditulis ke folder lokal agar alur verifikasi tetap dapat diuji. */
export async function sendMail(m: Mail): Promise<void> {
  if (!cfg.emailKey) {
    if (cfg.env === "production") throw new Error("EMAIL_API_KEY belum diisi")
    await mkdir(cfg.mailDir, { recursive: true })
    await writeFile(`${cfg.mailDir}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.json`, JSON.stringify(m, null, 2))
    return
  }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${cfg.emailKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from: cfg.emailFrom, to: [m.to], subject: m.subject, text: m.text }),
  })
  if (!r.ok) throw new Error(`Layanan email menjawab ${r.status}`)
}
