import { ensureEnv } from "./env.ts"

console.log(ensureEnv() ? ".env dibuat dengan rahasia acak." : ".env sudah ada dan tidak diubah.")
