-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'trader',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "verified_at" TIMESTAMPTZ(3),
    "policy_version" TEXT NOT NULL,
    "last_auth" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_profiles" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "display_name" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'id',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    "display_currency" TEXT NOT NULL DEFAULT 'USD',
    "theme" TEXT NOT NULL DEFAULT 'dark',
    "preferences" JSONB NOT NULL,
    "ai_consent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trading_accounts" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "alias" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "server_key" TEXT NOT NULL,
    "login_hash" TEXT NOT NULL,
    "login_mask" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "digits" INTEGER NOT NULL,
    "mode" TEXT NOT NULL,
    "broker_zone" TEXT,
    "offset_rules" JSONB,
    "status" TEXT NOT NULL DEFAULT 'active',
    "stream_seq" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trading_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "broker_connections" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "last_seen" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "broker_connected" BOOLEAN NOT NULL DEFAULT false,
    "resync_from" TIMESTAMPTZ(3),
    "resync_to" TIMESTAMPTZ(3),
    "matched_through" TIMESTAMPTZ(3),
    "processed" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "broker_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mt5_connections" (
    "id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "device_id" TEXT NOT NULL,
    "token_hash" TEXT,
    "prev_token_hash" TEXT,
    "expires_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "generation" INTEGER NOT NULL,
    "build" TEXT NOT NULL,
    "ea_version" TEXT NOT NULL,
    "seq" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mt5_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pairing_codes" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL,
    "claimed_at" TIMESTAMPTZ(3),
    "approved_at" TIMESTAMPTZ(3),
    "pending_device" TEXT,
    "claim" JSONB,
    "claim_hash" TEXT,
    "rejected_at" TIMESTAMPTZ(3),
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pairing_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "ticket" TEXT NOT NULL,
    "position_ref" TEXT,
    "symbol" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "volume" DECIMAL(38,16) NOT NULL,
    "remaining" DECIMAL(38,16) NOT NULL,
    "price" DECIMAL(38,16),
    "sl" DECIMAL(38,16),
    "tp" DECIMAL(38,16),
    "magic" TEXT,
    "comment" TEXT,
    "placed_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "observed_seq" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deals" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "ticket" TEXT NOT NULL,
    "order_ticket" TEXT,
    "position_ref" TEXT,
    "symbol" TEXT,
    "entry" TEXT,
    "kind" TEXT NOT NULL,
    "side" TEXT,
    "volume" DECIMAL(38,16),
    "price" DECIMAL(38,16),
    "sl" DECIMAL(38,16),
    "tp" DECIMAL(38,16),
    "profit" DECIMAL(38,16) NOT NULL,
    "commission" DECIMAL(38,16) NOT NULL,
    "swap" DECIMAL(38,16) NOT NULL,
    "fee" DECIMAL(38,16) NOT NULL,
    "magic" TEXT,
    "comment" TEXT,
    "broker_time_ms" BIGINT NOT NULL,
    "offset_min" INTEGER,
    "happened_at" TIMESTAMPTZ(3),
    "revision" INTEGER NOT NULL,
    "voided" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "deals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "positions" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "position_ref" TEXT NOT NULL,
    "ticket" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "volume" DECIMAL(38,16) NOT NULL,
    "avg_price" DECIMAL(38,16) NOT NULL,
    "current_price" DECIMAL(38,16),
    "sl" DECIMAL(38,16),
    "tp" DECIMAL(38,16),
    "floating" DECIMAL(38,16) NOT NULL,
    "swap" DECIMAL(38,16) NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL,
    "observed_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "seq" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_revisions" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "source_key" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "observed_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "source_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trades" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "episode_key" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "total_lots" DECIMAL(38,16) NOT NULL,
    "open_lots" DECIMAL(38,16) NOT NULL,
    "entry_price" DECIMAL(38,16) NOT NULL,
    "exit_price" DECIMAL(38,16),
    "initial_sl" DECIMAL(38,16),
    "initial_tp" DECIMAL(38,16),
    "risk_amount" DECIMAL(38,16),
    "reward_amount" DECIMAL(38,16),
    "opened_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "duration_ms" BIGINT,
    "gross" DECIMAL(38,16) NOT NULL,
    "commission" DECIMAL(38,16) NOT NULL,
    "swap" DECIMAL(38,16) NOT NULL,
    "fee" DECIMAL(38,16) NOT NULL,
    "net" DECIMAL(38,16) NOT NULL,
    "state" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "position_ref" TEXT,
    "review_reasons" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trade_allocations" (
    "id" UUID NOT NULL,
    "trade_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "leg" TEXT NOT NULL,
    "volume" DECIMAL(38,16) NOT NULL,
    "gross" DECIMAL(38,16) NOT NULL,
    "commission" DECIMAL(38,16) NOT NULL,
    "swap" DECIMAL(38,16) NOT NULL,
    "fee" DECIMAL(38,16) NOT NULL,
    "basis" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trade_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "strategies" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "description" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "strategies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "strategy_rules" (
    "id" UUID NOT NULL,
    "strategy_id" UUID NOT NULL,
    "section" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "strategy_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trading_sessions" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "start_min" INTEGER NOT NULL,
    "end_min" INTEGER NOT NULL,
    "priority" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trading_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emotions" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "emotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trade_journals" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "trade_id" UUID,
    "strategy_id" UUID,
    "session_id" UUID,
    "before_emotion_id" UUID,
    "after_emotion_id" UUID,
    "setup" TEXT,
    "market" TEXT,
    "entry_reason" TEXT,
    "exit_reason" TEXT,
    "mistakes" JSONB,
    "checklist" JSONB,
    "notes" TEXT,
    "lesson" TEXT,
    "rating" INTEGER,
    "reviewed_at" TIMESTAMPTZ(3),
    "revision" INTEGER NOT NULL,
    "link_state" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trade_journals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_revisions" (
    "id" UUID NOT NULL,
    "journal_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "journal_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trade_screenshots" (
    "id" UUID NOT NULL,
    "journal_id" UUID NOT NULL,
    "phase" TEXT NOT NULL,
    "object_key" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" BIGINT NOT NULL,
    "state" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trade_screenshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tags" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trade_tags" (
    "id" UUID NOT NULL,
    "trade_id" UUID NOT NULL,
    "tag_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trade_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_reflections" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "mood" TEXT NOT NULL,
    "habits" JSONB NOT NULL,
    "before" TEXT,
    "after" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "daily_reflections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_settings" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "basis" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "reset_min" INTEGER NOT NULL,
    "per_trade_pct" DECIMAL(38,16),
    "daily_pct" DECIMAL(38,16),
    "weekly_pct" DECIMAL(38,16),
    "max_dd_pct" DECIMAL(38,16),
    "max_trades" INTEGER,
    "challenge" JSONB,
    "effective_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "risk_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_violations" (
    "id" UUID NOT NULL,
    "rule_id" UUID NOT NULL,
    "rule_key" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "threshold" DECIMAL(38,16) NOT NULL,
    "observed" DECIMAL(38,16) NOT NULL,
    "evidence" JSONB NOT NULL,
    "acknowledged_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "risk_violations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_snapshots" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "observed_at" TIMESTAMPTZ(3) NOT NULL,
    "balance" DECIMAL(38,16) NOT NULL,
    "equity" DECIMAL(38,16) NOT NULL,
    "floating" DECIMAL(38,16) NOT NULL,
    "credit" DECIMAL(38,16) NOT NULL,
    "currency" TEXT NOT NULL,
    "resolution" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "account_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "balance_transactions" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(38,16) NOT NULL,
    "currency" TEXT NOT NULL,
    "mapped_by" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "booked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "balance_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_statistics" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "timezone" TEXT NOT NULL,
    "formula_version" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "pnl" DECIMAL(38,16) NOT NULL,
    "closed_net" DECIMAL(38,16) NOT NULL,
    "count" INTEGER NOT NULL,
    "wins" INTEGER NOT NULL,
    "losses" INTEGER NOT NULL,
    "equity_close" DECIMAL(38,16),
    "daily_return" DECIMAL(38,16),
    "coverage" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "daily_statistics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "dedup_key" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "state" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "synchronization_logs" (
    "id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "trace_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "from_at" TIMESTAMPTZ(3),
    "to_at" TIMESTAMPTZ(3),
    "error_code" TEXT,
    "processed" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "synchronization_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "synchronization_checkpoints" (
    "id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "stream" TEXT NOT NULL,
    "complete_through" TIMESTAMPTZ(3),
    "seq" BIGINT NOT NULL,
    "generation" INTEGER NOT NULL,
    "cursor" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "synchronization_checkpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingest_batches" (
    "id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "generation" INTEGER NOT NULL,
    "seq" BIGINT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "body" JSONB NOT NULL,
    "state" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ingest_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "topic" TEXT NOT NULL,
    "seq" BIGINT NOT NULL,
    "payload" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "plan" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "provider_ref" TEXT,
    "valid_to" TIMESTAMPTZ(3),
    "grace_to" TIMESTAMPTZ(3),
    "limits" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_events" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "event_ref" TEXT NOT NULL,
    "amount" DECIMAL(38,16) NOT NULL,
    "currency" TEXT NOT NULL,
    "invoice_ref" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "billing_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "object_type" TEXT NOT NULL,
    "object_key" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "reason" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "state" TEXT NOT NULL,
    "object_key" TEXT,
    "expires_at" TIMESTAMPTZ(3),
    "error_code" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "idempotency_ref" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insight_reports" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "formula_version" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "consent_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "insight_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_uploads" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "object_key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" BIGINT NOT NULL,
    "state" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "file_uploads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "body_hash" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "symbol_specs" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "symbol" TEXT NOT NULL,
    "tick_size" DECIMAL(38,16) NOT NULL,
    "tick_loss" DECIMAL(38,16) NOT NULL,
    "volume_min" DECIMAL(38,16) NOT NULL,
    "volume_max" DECIMAL(38,16) NOT NULL,
    "volume_step" DECIMAL(38,16) NOT NULL,
    "observed_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "symbol_specs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_credentials" (
    "user_id" UUID NOT NULL,
    "password_hash" TEXT,
    "google_sub" TEXT,

    CONSTRAINT "auth_credentials_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "secret_used" BOOLEAN NOT NULL DEFAULT false,
    "prev_hash" TEXT,
    "rotated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "device" TEXT NOT NULL,
    "restricted" BOOLEAN NOT NULL DEFAULT false,
    "mfa_at" TIMESTAMPTZ(3),
    "authenticated_at" TIMESTAMPTZ(3) NOT NULL,
    "last_seen" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),

    CONSTRAINT "auth_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mfa_factors" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "secret_enc" TEXT NOT NULL,
    "verified_at" TIMESTAMPTZ(3),
    "last_step" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "mfa_factors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "user_profiles_owner_id_key" ON "user_profiles"("owner_id");

-- CreateIndex
CREATE INDEX "trading_accounts_owner_id_status_idx" ON "trading_accounts"("owner_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "trading_accounts_owner_id_server_key_login_hash_key" ON "trading_accounts"("owner_id", "server_key", "login_hash");

-- CreateIndex
CREATE UNIQUE INDEX "broker_connections_account_id_key" ON "broker_connections"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "mt5_connections_broker_id_key" ON "mt5_connections"("broker_id");

-- CreateIndex
CREATE UNIQUE INDEX "mt5_connections_token_hash_key" ON "mt5_connections"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "mt5_connections_prev_token_hash_key" ON "mt5_connections"("prev_token_hash");

-- CreateIndex
CREATE INDEX "mt5_connections_device_id_idx" ON "mt5_connections"("device_id");

-- CreateIndex
CREATE UNIQUE INDEX "pairing_codes_code_hash_key" ON "pairing_codes"("code_hash");

-- CreateIndex
CREATE UNIQUE INDEX "pairing_codes_claim_hash_key" ON "pairing_codes"("claim_hash");

-- CreateIndex
CREATE INDEX "pairing_codes_account_id_expires_at_idx" ON "pairing_codes"("account_id", "expires_at");

-- CreateIndex
CREATE INDEX "orders_account_id_position_ref_idx" ON "orders"("account_id", "position_ref");

-- CreateIndex
CREATE UNIQUE INDEX "orders_account_id_ticket_key" ON "orders"("account_id", "ticket");

-- CreateIndex
CREATE INDEX "deals_account_id_happened_at_idx" ON "deals"("account_id", "happened_at");

-- CreateIndex
CREATE INDEX "deals_account_id_position_ref_idx" ON "deals"("account_id", "position_ref");

-- CreateIndex
CREATE UNIQUE INDEX "deals_account_id_ticket_key" ON "deals"("account_id", "ticket");

-- CreateIndex
CREATE INDEX "positions_account_id_closed_at_idx" ON "positions"("account_id", "closed_at");

-- CreateIndex
CREATE UNIQUE INDEX "positions_account_id_position_ref_key" ON "positions"("account_id", "position_ref");

-- CreateIndex
CREATE UNIQUE INDEX "source_revisions_account_id_kind_source_key_version_key" ON "source_revisions"("account_id", "kind", "source_key", "version");

-- CreateIndex
CREATE INDEX "trades_account_id_closed_at_idx" ON "trades"("account_id", "closed_at");

-- CreateIndex
CREATE INDEX "trades_account_id_symbol_opened_at_idx" ON "trades"("account_id", "symbol", "opened_at");

-- CreateIndex
CREATE INDEX "trades_account_id_position_ref_idx" ON "trades"("account_id", "position_ref");

-- CreateIndex
CREATE UNIQUE INDEX "trades_account_id_episode_key_key" ON "trades"("account_id", "episode_key");

-- CreateIndex
CREATE INDEX "trade_allocations_deal_id_idx" ON "trade_allocations"("deal_id");

-- CreateIndex
CREATE UNIQUE INDEX "trade_allocations_trade_id_deal_id_leg_key" ON "trade_allocations"("trade_id", "deal_id", "leg");

-- CreateIndex
CREATE UNIQUE INDEX "strategies_owner_id_name_version_key" ON "strategies"("owner_id", "name", "version");

-- CreateIndex
CREATE UNIQUE INDEX "strategy_rules_strategy_id_section_ordinal_key" ON "strategy_rules"("strategy_id", "section", "ordinal");

-- CreateIndex
CREATE UNIQUE INDEX "trading_sessions_owner_id_name_key" ON "trading_sessions"("owner_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "emotions_owner_id_label_key" ON "emotions"("owner_id", "label");

-- CreateIndex
CREATE UNIQUE INDEX "trade_journals_trade_id_key" ON "trade_journals"("trade_id");

-- CreateIndex
CREATE UNIQUE INDEX "journal_revisions_journal_id_revision_key" ON "journal_revisions"("journal_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "trade_screenshots_object_key_key" ON "trade_screenshots"("object_key");

-- CreateIndex
CREATE INDEX "trade_screenshots_journal_id_idx" ON "trade_screenshots"("journal_id");

-- CreateIndex
CREATE UNIQUE INDEX "tags_owner_id_label_key" ON "tags"("owner_id", "label");

-- CreateIndex
CREATE INDEX "trade_tags_tag_id_idx" ON "trade_tags"("tag_id");

-- CreateIndex
CREATE UNIQUE INDEX "trade_tags_trade_id_tag_id_key" ON "trade_tags"("trade_id", "tag_id");

-- CreateIndex
CREATE UNIQUE INDEX "daily_reflections_owner_id_day_key" ON "daily_reflections"("owner_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "risk_settings_account_id_version_key" ON "risk_settings"("account_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "risk_violations_rule_id_rule_key_period_threshold_key" ON "risk_violations"("rule_id", "rule_key", "period", "threshold");

-- CreateIndex
CREATE UNIQUE INDEX "account_snapshots_account_id_observed_at_resolution_key" ON "account_snapshots"("account_id", "observed_at", "resolution");

-- CreateIndex
CREATE UNIQUE INDEX "balance_transactions_deal_id_key" ON "balance_transactions"("deal_id");

-- CreateIndex
CREATE INDEX "balance_transactions_account_id_booked_at_idx" ON "balance_transactions"("account_id", "booked_at");

-- CreateIndex
CREATE UNIQUE INDEX "daily_statistics_account_id_day_timezone_formula_version_key" ON "daily_statistics"("account_id", "day", "timezone", "formula_version");

-- CreateIndex
CREATE INDEX "notifications_owner_id_created_at_idx" ON "notifications"("owner_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_owner_id_dedup_key_channel_key" ON "notifications"("owner_id", "dedup_key", "channel");

-- CreateIndex
CREATE INDEX "synchronization_logs_connection_id_created_at_idx" ON "synchronization_logs"("connection_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "synchronization_checkpoints_connection_id_stream_generation_key" ON "synchronization_checkpoints"("connection_id", "stream", "generation");

-- CreateIndex
CREATE INDEX "ingest_batches_state_created_at_idx" ON "ingest_batches"("state", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "ingest_batches_connection_id_generation_seq_key" ON "ingest_batches"("connection_id", "generation", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "ingest_batches_connection_id_idempotency_key_key" ON "ingest_batches"("connection_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "outbox_events_published_at_created_at_idx" ON "outbox_events"("published_at", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "outbox_events_account_id_seq_key" ON "outbox_events"("account_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_owner_id_key" ON "subscriptions"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_provider_ref_key" ON "subscriptions"("provider_ref");

-- CreateIndex
CREATE UNIQUE INDEX "billing_events_event_ref_key" ON "billing_events"("event_ref");

-- CreateIndex
CREATE INDEX "billing_events_subscription_id_created_at_idx" ON "billing_events"("subscription_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "jobs_owner_id_created_at_idx" ON "jobs"("owner_id", "created_at");

-- CreateIndex
CREATE INDEX "jobs_state_created_at_idx" ON "jobs"("state", "created_at");

-- CreateIndex
CREATE INDEX "insight_reports_owner_id_period_end_idx" ON "insight_reports"("owner_id", "period_end");

-- CreateIndex
CREATE UNIQUE INDEX "file_uploads_object_key_key" ON "file_uploads"("object_key");

-- CreateIndex
CREATE INDEX "file_uploads_owner_id_state_idx" ON "file_uploads"("owner_id", "state");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_owner_id_endpoint_key_hash_key" ON "idempotency_records"("owner_id", "endpoint", "key_hash");

-- CreateIndex
CREATE UNIQUE INDEX "symbol_specs_account_id_symbol_key" ON "symbol_specs"("account_id", "symbol");

-- CreateIndex
CREATE UNIQUE INDEX "auth_credentials_google_sub_key" ON "auth_credentials"("google_sub");

-- CreateIndex
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_tokens_token_hash_key" ON "auth_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "mfa_factors_user_id_idx" ON "mfa_factors"("user_id");

-- AddForeignKey
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_accounts" ADD CONSTRAINT "trading_accounts_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broker_connections" ADD CONSTRAINT "broker_connections_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mt5_connections" ADD CONSTRAINT "mt5_connections_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "broker_connections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pairing_codes" ADD CONSTRAINT "pairing_codes_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "positions" ADD CONSTRAINT "positions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_revisions" ADD CONSTRAINT "source_revisions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trades" ADD CONSTRAINT "trades_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_allocations" ADD CONSTRAINT "trade_allocations_trade_id_fkey" FOREIGN KEY ("trade_id") REFERENCES "trades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_allocations" ADD CONSTRAINT "trade_allocations_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "strategy_rules" ADD CONSTRAINT "strategy_rules_strategy_id_fkey" FOREIGN KEY ("strategy_id") REFERENCES "strategies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_sessions" ADD CONSTRAINT "trading_sessions_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emotions" ADD CONSTRAINT "emotions_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_journals" ADD CONSTRAINT "trade_journals_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_journals" ADD CONSTRAINT "trade_journals_trade_id_fkey" FOREIGN KEY ("trade_id") REFERENCES "trades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_journals" ADD CONSTRAINT "trade_journals_strategy_id_fkey" FOREIGN KEY ("strategy_id") REFERENCES "strategies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_journals" ADD CONSTRAINT "trade_journals_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "trading_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_journals" ADD CONSTRAINT "trade_journals_before_emotion_id_fkey" FOREIGN KEY ("before_emotion_id") REFERENCES "emotions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_journals" ADD CONSTRAINT "trade_journals_after_emotion_id_fkey" FOREIGN KEY ("after_emotion_id") REFERENCES "emotions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_revisions" ADD CONSTRAINT "journal_revisions_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "trade_journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_screenshots" ADD CONSTRAINT "trade_screenshots_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "trade_journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tags" ADD CONSTRAINT "tags_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_tags" ADD CONSTRAINT "trade_tags_trade_id_fkey" FOREIGN KEY ("trade_id") REFERENCES "trades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_tags" ADD CONSTRAINT "trade_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_reflections" ADD CONSTRAINT "daily_reflections_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_settings" ADD CONSTRAINT "risk_settings_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_violations" ADD CONSTRAINT "risk_violations_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "risk_settings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_snapshots" ADD CONSTRAINT "account_snapshots_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balance_transactions" ADD CONSTRAINT "balance_transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balance_transactions" ADD CONSTRAINT "balance_transactions_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_statistics" ADD CONSTRAINT "daily_statistics_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "synchronization_logs" ADD CONSTRAINT "synchronization_logs_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "mt5_connections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "synchronization_checkpoints" ADD CONSTRAINT "synchronization_checkpoints_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "mt5_connections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingest_batches" ADD CONSTRAINT "ingest_batches_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "mt5_connections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_events" ADD CONSTRAINT "billing_events_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insight_reports" ADD CONSTRAINT "insight_reports_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insight_reports" ADD CONSTRAINT "insight_reports_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_uploads" ADD CONSTRAINT "file_uploads_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "symbol_specs" ADD CONSTRAINT "symbol_specs_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "trading_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_credentials" ADD CONSTRAINT "auth_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_tokens" ADD CONSTRAINT "auth_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mfa_factors" ADD CONSTRAINT "mfa_factors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

