import { defineConfig } from "prisma/config"

export default defineConfig({
  schema: "schema.prisma",
  migrations: { path: "migrations" },
  datasource: { url: process.env.DATABASE_MIGRATION_URL ?? "postgresql://localhost:5432/tradelogix" },
})
