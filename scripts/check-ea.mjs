// EA tidak boleh memuat fungsi eksekusi, dan berkas unduhan harus sama dengan sumber serta manifest.
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

const root = new URL("../", import.meta.url)
const read = (p) => readFileSync(new URL(p, root))
const source = read("connectors/mt5/TradeLogix.mq5").toString("utf8")
const banned = source.match(/\b(OrderSend(Async)?|OrderCheck|CTrade|PositionClose|PositionModify)\b|#import/g)
if (banned) throw new Error(`EA memuat fungsi terlarang: ${[...new Set(banned)].join(", ")}`)
const manifest = JSON.parse(read("apps/web/public/ea/manifest.json").toString("utf8"))
if (!source.includes(`"${manifest.version}"`)) throw new Error("Versi manifest berbeda dari EA_VERSION")
for (const [name, info] of Object.entries(manifest.files)) {
  const published = read(`apps/web/public/ea/${name}`)
  if (createHash("sha256").update(published).digest("hex") !== info.sha256) throw new Error(`Hash ${name} tidak cocok dengan manifest`)
  if (!published.equals(read(`connectors/mt5/${name}`))) throw new Error(`${name} di public/ea berbeda dari connectors/mt5`)
}
console.log(`EA ${manifest.version} hanya membaca data dan cocok dengan manifest.`)
