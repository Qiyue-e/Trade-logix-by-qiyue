CREATE TABLE "terminal_logins" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "server" TEXT NOT NULL,
    "secret_enc" TEXT,
    "state" TEXT NOT NULL DEFAULT 'queued',
    "error" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "symbol" TEXT,
    "pairing_id" UUID,
    "connected_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "terminal_logins_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "terminal_hosts" (
    "id" TEXT NOT NULL,
    "servers" JSONB NOT NULL,
    "seen_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "terminal_hosts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "terminal_logins_account_id_key" ON "terminal_logins"("account_id");
CREATE UNIQUE INDEX "terminal_logins_pairing_id_key" ON "terminal_logins"("pairing_id");
ALTER TABLE "terminal_logins" ADD CONSTRAINT "terminal_logins_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hanya peran sistem yang boleh membaca tabel ini. Peran aplikasi tidak mendapat izin apa pun, jadi rahasia tidak dapat bocor lewat kueri pemilik.
ALTER TABLE "terminal_logins" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "terminal_hosts" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "terminal_logins", "terminal_hosts" TO tradelogix_system;
CREATE POLICY system_all ON "terminal_logins" TO tradelogix_system USING (true) WITH CHECK (true);
CREATE POLICY system_all ON "terminal_hosts" TO tradelogix_system USING (true) WITH CHECK (true);
