/** Setelah memulihkan cadangan, hapus lagi akun yang sudah dihapus sesudah cadangan itu dibuat. */
import { readFileSync } from "node:fs"
import { asSystem, closeDb } from "../packages/db/src/index.ts"
import { deleteOwner } from "../apps/worker/src/jobs.ts"

const file = process.argv[2]
if (!file) { console.error("Pemakaian: pnpm deletions:reapply <deleted-users-….txt>"); process.exit(1) }
const ids = readFileSync(file, "utf8").split(/\r?\n/).map((x) => x.trim()).filter(Boolean)
if (ids.some((x) => !/^[0-9a-f-]{36}$/i.test(x))) throw new Error("Berkas memuat baris yang bukan UUID")
let n = 0
for (const id of ids) {
  const u = await asSystem((tx) => tx.users.findUnique({ where: { id } }))
  if (!u || u.status === "deleted") continue
  await deleteOwner(id)
  n++
}
console.log(`${n} dari ${ids.length} akun dihapus lagi.`)
await closeDb()
