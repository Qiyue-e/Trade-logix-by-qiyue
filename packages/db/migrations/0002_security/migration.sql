-- Kebijakan baris, hak akses, dan integritas lintas relasi.
-- Dua peran runtime tanpa BYPASSRLS dan tanpa kepemilikan tabel:
--   tradelogix_app    permintaan atas nama satu pemilik (app.user_id disetel per transaksi)
--   tradelogix_system autentikasi, konektor, pekerja, dan admin
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tradelogix_app') THEN CREATE ROLE tradelogix_app NOLOGIN NOBYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tradelogix_system') THEN CREATE ROLE tradelogix_system NOLOGIN NOBYPASSRLS; END IF;
END $$;

GRANT USAGE ON SCHEMA public TO tradelogix_app, tradelogix_system;

CREATE FUNCTION tl_uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

-- Tolak bawaan: RLS aktif di semua tabel, lalu kebijakan dibuka satu per satu.
DO $$
DECLARE t text; via record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO tradelogix_system', t);
    EXECUTE format('CREATE POLICY system_all ON %I TO tradelogix_system USING (true) WITH CHECK (true)', t);
  END LOOP;

  -- Tabel yang boleh ditulis pemilik.
  FOREACH t IN ARRAY ARRAY['user_profiles','strategies','trading_sessions','emotions','trade_journals','tags','daily_reflections',
    'notifications','jobs','insight_reports','file_uploads','idempotency_records'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO tradelogix_app', t);
    EXECUTE format('CREATE POLICY owner_all ON %I TO tradelogix_app USING (owner_id = tl_uid()) WITH CHECK (owner_id = tl_uid())', t);
  END LOOP;

  GRANT SELECT, INSERT ON trading_accounts TO tradelogix_app;
  GRANT UPDATE (alias, status, broker_zone, offset_rules, stream_seq, updated_at) ON trading_accounts TO tradelogix_app;
  CREATE POLICY owner_all ON trading_accounts TO tradelogix_app USING (owner_id = tl_uid()) WITH CHECK (owner_id = tl_uid());

  GRANT SELECT ON users, subscriptions TO tradelogix_app;
  CREATE POLICY owner_read ON users FOR SELECT TO tradelogix_app USING (id = tl_uid());
  CREATE POLICY owner_read ON subscriptions FOR SELECT TO tradelogix_app USING (owner_id = tl_uid());
  GRANT INSERT ON audit_logs TO tradelogix_app;
  CREATE POLICY owner_append ON audit_logs FOR INSERT TO tradelogix_app WITH CHECK (actor_id = tl_uid());

  -- Bukti broker hanya dapat dibaca pemilik. Tidak ada jalur API untuk mengubah nominal sumber.
  FOR via IN SELECT * FROM (VALUES
    ('broker_connections','account_id','trading_accounts'), ('orders','account_id','trading_accounts'),
    ('deals','account_id','trading_accounts'), ('positions','account_id','trading_accounts'),
    ('source_revisions','account_id','trading_accounts'), ('account_snapshots','account_id','trading_accounts'),
    ('balance_transactions','account_id','trading_accounts'), ('daily_statistics','account_id','trading_accounts'),
    ('symbol_specs','account_id','trading_accounts'), ('mt5_connections','broker_id','broker_connections'),
    ('synchronization_logs','connection_id','mt5_connections'), ('synchronization_checkpoints','connection_id','mt5_connections'),
    ('ingest_batches','connection_id','mt5_connections'), ('trade_allocations','trade_id','trades'),
    ('risk_violations','rule_id','risk_settings'), ('billing_events','subscription_id','subscriptions')) v(tbl, col, parent) LOOP
    EXECUTE format('GRANT SELECT ON %I TO tradelogix_app', via.tbl);
    EXECUTE format('CREATE POLICY owner_read ON %I FOR SELECT TO tradelogix_app USING (%I IN (SELECT id FROM %I))', via.tbl, via.col, via.parent);
  END LOOP;

  -- Turunan dari objek milik pemilik. Subkueri tunduk pada RLS induknya.
  FOR via IN SELECT * FROM (VALUES
    ('outbox_events','account_id','trading_accounts'), ('risk_settings','account_id','trading_accounts'),
    ('strategy_rules','strategy_id','strategies'), ('journal_revisions','journal_id','trade_journals'),
    ('trade_screenshots','journal_id','trade_journals')) v(tbl, col, parent) LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO tradelogix_app', via.tbl);
    EXECUTE format('CREATE POLICY owner_all ON %I TO tradelogix_app USING (%I IN (SELECT id FROM %I)) WITH CHECK (%I IN (SELECT id FROM %I))',
      via.tbl, via.col, via.parent, via.col, via.parent);
  END LOOP;
END $$;

GRANT UPDATE (kind, state, mapped_by, updated_at) ON balance_transactions TO tradelogix_app;
CREATE POLICY owner_classify ON balance_transactions FOR UPDATE TO tradelogix_app
  USING (account_id IN (SELECT id FROM trading_accounts)) WITH CHECK (account_id IN (SELECT id FROM trading_accounts));

-- TL-12: pemilik hanya dapat menulis trade manual, juga bila lapisan API keliru.
GRANT SELECT, INSERT, UPDATE ON trades TO tradelogix_app;
CREATE POLICY owner_read ON trades FOR SELECT TO tradelogix_app USING (account_id IN (SELECT id FROM trading_accounts));
CREATE POLICY manual_insert ON trades FOR INSERT TO tradelogix_app
  WITH CHECK (source = 'manual' AND account_id IN (SELECT id FROM trading_accounts WHERE source = 'manual'));
CREATE POLICY manual_update ON trades FOR UPDATE TO tradelogix_app
  USING (source = 'manual' AND account_id IN (SELECT id FROM trading_accounts)) WITH CHECK (source = 'manual' AND account_id IN (SELECT id FROM trading_accounts));

GRANT SELECT, INSERT, DELETE ON trade_tags TO tradelogix_app;
CREATE POLICY owner_all ON trade_tags TO tradelogix_app
  USING (trade_id IN (SELECT id FROM trades)) WITH CHECK (trade_id IN (SELECT id FROM trades) AND tag_id IN (SELECT id FROM tags));

-- Batas nilai.
ALTER TABLE trade_journals ADD CHECK (rating BETWEEN 1 AND 5);
ALTER TABLE trades ADD CHECK (total_lots > 0), ADD CHECK (open_lots >= 0), ADD CHECK (closed_at IS NULL OR closed_at >= opened_at);
ALTER TABLE trade_allocations ADD CHECK (volume > 0), ADD CHECK (leg IN ('open','close'));
ALTER TABLE trading_sessions ADD CHECK (start_min BETWEEN 0 AND 1439), ADD CHECK (end_min BETWEEN 0 AND 1439);
ALTER TABLE risk_settings ADD CHECK (reset_min BETWEEN 0 AND 1439), ADD CHECK (daily_pct > 0 AND daily_pct <= 100),
  ADD CHECK (weekly_pct > 0 AND weekly_pct <= 100), ADD CHECK (max_dd_pct > 0 AND max_dd_pct <= 100);

-- Kepemilikan lintas relasi.
CREATE FUNCTION tl_same_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'trade_allocations' THEN
    IF (SELECT account_id FROM trades WHERE id = NEW.trade_id) IS DISTINCT FROM (SELECT account_id FROM deals WHERE id = NEW.deal_id) THEN
      RAISE EXCEPTION 'alokasi lintas akun';
    END IF;
  ELSIF NEW.account_id IS DISTINCT FROM (SELECT account_id FROM deals WHERE id = NEW.deal_id) THEN
    RAISE EXCEPTION 'transaksi saldo lintas akun';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER same_account BEFORE INSERT OR UPDATE ON trade_allocations FOR EACH ROW EXECUTE FUNCTION tl_same_account();
CREATE TRIGGER same_account BEFORE INSERT OR UPDATE ON balance_transactions FOR EACH ROW EXECUTE FUNCTION tl_same_account();

CREATE FUNCTION tl_journal_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.trade_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM trades t JOIN trading_accounts a ON a.id = t.account_id WHERE t.id = NEW.trade_id AND a.owner_id = NEW.owner_id))
  OR (NEW.strategy_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM strategies WHERE id = NEW.strategy_id AND owner_id = NEW.owner_id))
  OR (NEW.session_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM trading_sessions WHERE id = NEW.session_id AND owner_id = NEW.owner_id))
  OR (NEW.before_emotion_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM emotions WHERE id = NEW.before_emotion_id AND owner_id = NEW.owner_id))
  OR (NEW.after_emotion_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM emotions WHERE id = NEW.after_emotion_id AND owner_id = NEW.owner_id)) THEN
    RAISE EXCEPTION 'relasi jurnal lintas pemilik';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER journal_owner BEFORE INSERT OR UPDATE ON trade_journals FOR EACH ROW EXECUTE FUNCTION tl_journal_owner();
