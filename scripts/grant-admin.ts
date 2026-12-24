import { asSystem, audit, closeDb } from "../packages/db/src/index.ts"

const [email, role = "admin", ...reason] = process.argv.slice(2)
if (!email || !["admin", "support", "trader"].includes(role) || !reason.length) {
  console.error('Pemakaian: pnpm admin:grant <email> <admin|support|trader> "<alasan>"')
  process.exit(1)
}
await asSystem(async (tx) => {
  const u = await tx.users.findUnique({ where: { email: email.toLowerCase() } })
  if (!u) throw new Error("Pengguna tidak ditemukan")
  await tx.users.update({ where: { id: u.id }, data: { role } })
  await audit(tx, { actor: null, action: "role.changed", type: "user", key: u.id, requestId: "cli", reason: reason.join(" "), metadata: { from: u.role, to: role } })
})
console.log(`Peran diubah menjadi ${role}. Akun operasi wajib memasang MFA sebelum membuka halaman Admin.`)
await closeDb()
