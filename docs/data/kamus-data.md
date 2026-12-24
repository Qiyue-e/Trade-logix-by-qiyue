# Kamus data TradeLogix

Contoh skema PostgreSQL untuk Prisma ORM 7. Semua ID bertipe UUID. Default uuid() dan pembaruan @updatedAt dijalankan oleh Prisma. Untuk SQL di luar ORM, berikan nilai eksplisit. Waktu UTC kecuali kolom broker mentah dan tanggal agregat. Tanda hubung berarti tanpa default. Tabel yang menyimpan data mentah hanya dapat diakses oleh layanan internal.

## users

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | — | PK |
| email | text | Tidak | — |  UNIQUE |
| role | text | Tidak | "trader" |  |
| status | text | Tidak | "pending" |  |
| verified_at | timestamptz(3) | Ya | — |  |
| policy_version | text | Tidak | — |  |
| last_auth | timestamptz(3) | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |


Indeks implisit pada PK dan setiap UNIQUE.

## user_profiles

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id UNIQUE |
| display_name | text | Tidak | — |  |
| locale | text | Tidak | "id" |  |
| timezone | text | Tidak | "Asia/Jakarta" |  |
| display_currency | text | Tidak | "USD" |  |
| theme | text | Tidak | "dark" |  |
| preferences | jsonb | Tidak | — |  |
| ai_consent_at | timestamptz(3) | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |


Indeks implisit pada PK dan setiap UNIQUE.

## trading_accounts

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| alias | text | Tidak | — |  |
| source | text | Tidak | — |  |
| server_key | text | Tidak | — |  |
| login_hash | text | Tidak | — |  |
| login_mask | text | Tidak | — |  |
| currency | text | Tidak | — |  |
| digits | integer | Tidak | — |  |
| mode | text | Tidak | — |  |
| broker_zone | text | Ya | — |  |
| offset_rules | jsonb | Ya | — |  |
| status | text | Tidak | "active" |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (owner_id, server_key, login_hash)
- INDEX (owner_id, status)

Indeks implisit pada PK dan setiap UNIQUE.

## broker_connections

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id UNIQUE |
| provider | text | Tidak | — |  |
| status | text | Tidak | — |  |
| last_seen | timestamptz(3) | Ya | — |  |
| last_error | text | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |


Indeks implisit pada PK dan setiap UNIQUE.

## mt5_connections

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| broker_id | uuid | Tidak | — | FK → broker_connections.id UNIQUE |
| device_id | text | Tidak | — |  |
| token_hash | text | Ya | — |  |
| expires_at | timestamptz(3) | Ya | — |  |
| revoked_at | timestamptz(3) | Ya | — |  |
| generation | integer | Tidak | — |  |
| build | text | Tidak | — |  |
| ea_version | text | Tidak | — |  |
| seq | bigint | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- INDEX (device_id)

Indeks implisit pada PK dan setiap UNIQUE.

## pairing_codes

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| code_hash | text | Tidak | — |  UNIQUE |
| expires_at | timestamptz(3) | Tidak | — |  |
| attempts | integer | Tidak | — |  |
| claimed_at | timestamptz(3) | Ya | — |  |
| approved_at | timestamptz(3) | Ya | — |  |
| pending_device | text | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- INDEX (account_id, expires_at)

Indeks implisit pada PK dan setiap UNIQUE.

## orders

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| ticket | text | Tidak | — |  |
| position_ref | text | Ya | — |  |
| symbol | text | Tidak | — |  |
| kind | text | Tidak | — |  |
| side | text | Tidak | — |  |
| state | text | Tidak | — |  |
| volume | numeric(38,16) | Tidak | — |  |
| remaining | numeric(38,16) | Tidak | — |  |
| price | numeric(38,16) | Ya | — |  |
| sl | numeric(38,16) | Ya | — |  |
| tp | numeric(38,16) | Ya | — |  |
| magic | text | Ya | — |  |
| comment | text | Ya | — |  |
| placed_at | timestamptz(3) | Tidak | — |  |
| ended_at | timestamptz(3) | Ya | — |  |
| observed_seq | bigint | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (account_id, ticket)
- INDEX (account_id, position_ref)

Indeks implisit pada PK dan setiap UNIQUE.

## deals

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| ticket | text | Tidak | — |  |
| order_ticket | text | Ya | — |  |
| position_ref | text | Ya | — |  |
| symbol | text | Ya | — |  |
| entry | text | Ya | — |  |
| kind | text | Tidak | — |  |
| side | text | Ya | — |  |
| volume | numeric(38,16) | Ya | — |  |
| price | numeric(38,16) | Ya | — |  |
| sl | numeric(38,16) | Ya | — |  |
| tp | numeric(38,16) | Ya | — |  |
| profit | numeric(38,16) | Tidak | — |  |
| commission | numeric(38,16) | Tidak | — |  |
| swap | numeric(38,16) | Tidak | — |  |
| fee | numeric(38,16) | Tidak | — |  |
| magic | text | Ya | — |  |
| comment | text | Ya | — |  |
| broker_time_ms | bigint | Tidak | — |  |
| offset_min | integer | Ya | — |  |
| happened_at | timestamptz(3) | Ya | — |  |
| revision | integer | Tidak | — |  |
| voided | boolean | Tidak | false |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (account_id, ticket)
- INDEX (account_id, happened_at)
- INDEX (account_id, position_ref)

Indeks implisit pada PK dan setiap UNIQUE.

## positions

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| position_ref | text | Tidak | — |  |
| ticket | text | Tidak | — |  |
| symbol | text | Tidak | — |  |
| side | text | Tidak | — |  |
| volume | numeric(38,16) | Tidak | — |  |
| avg_price | numeric(38,16) | Tidak | — |  |
| current_price | numeric(38,16) | Ya | — |  |
| sl | numeric(38,16) | Ya | — |  |
| tp | numeric(38,16) | Ya | — |  |
| floating | numeric(38,16) | Tidak | — |  |
| swap | numeric(38,16) | Tidak | — |  |
| opened_at | timestamptz(3) | Tidak | — |  |
| observed_at | timestamptz(3) | Tidak | — |  |
| closed_at | timestamptz(3) | Ya | — |  |
| seq | bigint | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (account_id, position_ref)
- INDEX (account_id, closed_at)

Indeks implisit pada PK dan setiap UNIQUE.

## source_revisions

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| kind | text | Tidak | — |  |
| source_key | text | Tidak | — |  |
| version | integer | Tidak | — |  |
| payload | jsonb | Tidak | — |  |
| reason | text | Tidak | — |  |
| observed_at | timestamptz(3) | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (account_id, kind, source_key, version)

Indeks implisit pada PK dan setiap UNIQUE.

## trades

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| source | text | Tidak | — |  |
| episode_key | text | Tidak | — |  |
| symbol | text | Tidak | — |  |
| side | text | Tidak | — |  |
| total_lots | numeric(38,16) | Tidak | — |  |
| open_lots | numeric(38,16) | Tidak | — |  |
| entry_price | numeric(38,16) | Tidak | — |  |
| exit_price | numeric(38,16) | Ya | — |  |
| initial_sl | numeric(38,16) | Ya | — |  |
| initial_tp | numeric(38,16) | Ya | — |  |
| risk_amount | numeric(38,16) | Ya | — |  |
| reward_amount | numeric(38,16) | Ya | — |  |
| opened_at | timestamptz(3) | Tidak | — |  |
| closed_at | timestamptz(3) | Ya | — |  |
| duration_ms | bigint | Ya | — |  |
| gross | numeric(38,16) | Tidak | — |  |
| commission | numeric(38,16) | Tidak | — |  |
| swap | numeric(38,16) | Tidak | — |  |
| fee | numeric(38,16) | Tidak | — |  |
| net | numeric(38,16) | Tidak | — |  |
| state | text | Tidak | — |  |
| revision | integer | Tidak | — |  |
| deleted_at | timestamptz(3) | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (account_id, episode_key)
- INDEX (account_id, closed_at)
- INDEX (account_id, symbol, opened_at)

Indeks implisit pada PK dan setiap UNIQUE.

## trade_allocations

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| trade_id | uuid | Tidak | — | FK → trades.id |
| deal_id | uuid | Tidak | — | FK → deals.id |
| leg | text | Tidak | — |  |
| volume | numeric(38,16) | Tidak | — |  |
| gross | numeric(38,16) | Tidak | — |  |
| commission | numeric(38,16) | Tidak | — |  |
| swap | numeric(38,16) | Tidak | — |  |
| fee | numeric(38,16) | Tidak | — |  |
| basis | text | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (trade_id, deal_id, leg)
- INDEX (deal_id)

Indeks implisit pada PK dan setiap UNIQUE.

## strategies

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| name | text | Tidak | — |  |
| version | integer | Tidak | — |  |
| description | text | Ya | — |  |
| archived_at | timestamptz(3) | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (owner_id, name, version)

Indeks implisit pada PK dan setiap UNIQUE.

## strategy_rules

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| strategy_id | uuid | Tidak | — | FK → strategies.id |
| section | text | Tidak | — |  |
| text | text | Tidak | — |  |
| ordinal | integer | Tidak | — |  |
| required | boolean | Tidak | true |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (strategy_id, section, ordinal)

Indeks implisit pada PK dan setiap UNIQUE.

## trading_sessions

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| name | text | Tidak | — |  |
| timezone | text | Tidak | — |  |
| start_min | integer | Tidak | — |  |
| end_min | integer | Tidak | — |  |
| priority | integer | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (owner_id, name)

Indeks implisit pada PK dan setiap UNIQUE.

## emotions

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| label | text | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (owner_id, label)

Indeks implisit pada PK dan setiap UNIQUE.

## trade_journals

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| trade_id | uuid | Ya | — | FK → trades.id UNIQUE |
| strategy_id | uuid | Ya | — | FK → strategies.id |
| session_id | uuid | Ya | — | FK → trading_sessions.id |
| before_emotion_id | uuid | Ya | — | FK → emotions.id |
| after_emotion_id | uuid | Ya | — | FK → emotions.id |
| setup | text | Ya | — |  |
| market | text | Ya | — |  |
| entry_reason | text | Ya | — |  |
| exit_reason | text | Ya | — |  |
| mistakes | jsonb | Ya | — |  |
| checklist | jsonb | Ya | — |  |
| notes | text | Ya | — |  |
| lesson | text | Ya | — |  |
| rating | integer | Ya | — |  |
| reviewed_at | timestamptz(3) | Ya | — |  |
| revision | integer | Tidak | — |  |
| link_state | text | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |


Indeks implisit pada PK dan setiap UNIQUE.

## journal_revisions

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| journal_id | uuid | Tidak | — | FK → trade_journals.id |
| revision | integer | Tidak | — |  |
| content | jsonb | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (journal_id, revision)

Indeks implisit pada PK dan setiap UNIQUE.

## trade_screenshots

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| journal_id | uuid | Tidak | — | FK → trade_journals.id |
| phase | text | Tidak | — |  |
| object_key | text | Tidak | — |  UNIQUE |
| mime | text | Tidak | — |  |
| bytes | bigint | Tidak | — |  |
| state | text | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- INDEX (journal_id)

Indeks implisit pada PK dan setiap UNIQUE.

## tags

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| label | text | Tidak | — |  |
| color | text | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (owner_id, label)

Indeks implisit pada PK dan setiap UNIQUE.

## trade_tags

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| trade_id | uuid | Tidak | — | FK → trades.id |
| tag_id | uuid | Tidak | — | FK → tags.id |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (trade_id, tag_id)
- INDEX (tag_id)

Indeks implisit pada PK dan setiap UNIQUE.

## daily_reflections

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| day | date | Tidak | — |  |
| mood | text | Tidak | — |  |
| habits | jsonb | Tidak | — |  |
| before | text | Ya | — |  |
| after | text | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (owner_id, day)

Indeks implisit pada PK dan setiap UNIQUE.

## risk_settings

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| version | integer | Tidak | — |  |
| basis | text | Tidak | — |  |
| timezone | text | Tidak | — |  |
| reset_min | integer | Tidak | — |  |
| per_trade_pct | numeric(38,16) | Ya | — |  |
| daily_pct | numeric(38,16) | Ya | — |  |
| weekly_pct | numeric(38,16) | Ya | — |  |
| max_dd_pct | numeric(38,16) | Ya | — |  |
| max_trades | integer | Ya | — |  |
| challenge | jsonb | Ya | — |  |
| effective_at | timestamptz(3) | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (account_id, version)

Indeks implisit pada PK dan setiap UNIQUE.

## risk_violations

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| rule_id | uuid | Tidak | — | FK → risk_settings.id |
| rule_key | text | Tidak | — |  |
| period | text | Tidak | — |  |
| threshold | numeric(38,16) | Tidak | — |  |
| observed | numeric(38,16) | Tidak | — |  |
| evidence | jsonb | Tidak | — |  |
| acknowledged_at | timestamptz(3) | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (rule_id, rule_key, period, threshold)

Indeks implisit pada PK dan setiap UNIQUE.

## account_snapshots

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| observed_at | timestamptz(3) | Tidak | — |  |
| balance | numeric(38,16) | Tidak | — |  |
| equity | numeric(38,16) | Tidak | — |  |
| floating | numeric(38,16) | Tidak | — |  |
| credit | numeric(38,16) | Tidak | — |  |
| currency | text | Tidak | — |  |
| resolution | text | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (account_id, observed_at, resolution)

Indeks implisit pada PK dan setiap UNIQUE.

## balance_transactions

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| deal_id | uuid | Tidak | — | FK → deals.id UNIQUE |
| kind | text | Tidak | — |  |
| amount | numeric(38,16) | Tidak | — |  |
| currency | text | Tidak | — |  |
| mapped_by | text | Tidak | — |  |
| state | text | Tidak | — |  |
| booked_at | timestamptz(3) | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- INDEX (account_id, booked_at)

Indeks implisit pada PK dan setiap UNIQUE.

## daily_statistics

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| day | date | Tidak | — |  |
| timezone | text | Tidak | — |  |
| formula_version | text | Tidak | — |  |
| currency | text | Tidak | — |  |
| pnl | numeric(38,16) | Tidak | — |  |
| closed_net | numeric(38,16) | Tidak | — |  |
| count | integer | Tidak | — |  |
| wins | integer | Tidak | — |  |
| losses | integer | Tidak | — |  |
| equity_close | numeric(38,16) | Ya | — |  |
| daily_return | numeric(38,16) | Ya | — |  |
| coverage | text | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (account_id, day, timezone, formula_version)

Indeks implisit pada PK dan setiap UNIQUE.

## notifications

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| dedup_key | text | Tidak | — |  |
| channel | text | Tidak | — |  |
| kind | text | Tidak | — |  |
| data | jsonb | Tidak | — |  |
| state | text | Tidak | — |  |
| read_at | timestamptz(3) | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (owner_id, dedup_key, channel)
- INDEX (owner_id, created_at)

Indeks implisit pada PK dan setiap UNIQUE.

## synchronization_logs

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| connection_id | uuid | Tidak | — | FK → mt5_connections.id |
| trace_id | text | Tidak | — |  |
| status | text | Tidak | — |  |
| from_at | timestamptz(3) | Ya | — |  |
| to_at | timestamptz(3) | Ya | — |  |
| error_code | text | Ya | — |  |
| processed | integer | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- INDEX (connection_id, created_at)

Indeks implisit pada PK dan setiap UNIQUE.

## synchronization_checkpoints

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| connection_id | uuid | Tidak | — | FK → mt5_connections.id |
| stream | text | Tidak | — |  |
| complete_through | timestamptz(3) | Ya | — |  |
| seq | bigint | Tidak | — |  |
| generation | integer | Tidak | — |  |
| cursor | text | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (connection_id, stream, generation)

Indeks implisit pada PK dan setiap UNIQUE.

## ingest_batches

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| connection_id | uuid | Tidak | — | FK → mt5_connections.id |
| generation | integer | Tidak | — |  |
| seq | bigint | Tidak | — |  |
| idempotency_key | text | Tidak | — |  |
| checksum | text | Tidak | — |  |
| body | jsonb | Tidak | — |  |
| state | text | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (connection_id, generation, seq)
- UNIQUE (connection_id, idempotency_key)
- INDEX (state, created_at)

Indeks implisit pada PK dan setiap UNIQUE.

## outbox_events

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| topic | text | Tidak | — |  |
| seq | bigint | Tidak | — |  |
| payload | jsonb | Tidak | — |  |
| attempts | integer | Tidak | — |  |
| published_at | timestamptz(3) | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (account_id, seq)
- INDEX (published_at, created_at)

Indeks implisit pada PK dan setiap UNIQUE.

## subscriptions

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id UNIQUE |
| plan | text | Tidak | — |  |
| status | text | Tidak | — |  |
| provider_ref | text | Ya | — |  UNIQUE |
| valid_to | timestamptz(3) | Ya | — |  |
| grace_to | timestamptz(3) | Ya | — |  |
| limits | jsonb | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |


Indeks implisit pada PK dan setiap UNIQUE.

## billing_events

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| subscription_id | uuid | Tidak | — | FK → subscriptions.id |
| event_ref | text | Tidak | — |  UNIQUE |
| amount | numeric(38,16) | Tidak | — |  |
| currency | text | Tidak | — |  |
| invoice_ref | text | Tidak | — |  |
| status | text | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- INDEX (subscription_id, created_at)

Indeks implisit pada PK dan setiap UNIQUE.

## audit_logs

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| actor_id | uuid | Ya | — | FK → users.id |
| action | text | Tidak | — |  |
| object_type | text | Tidak | — |  |
| object_key | text | Tidak | — |  |
| request_id | text | Tidak | — |  |
| reason | text | Ya | — |  |
| metadata | jsonb | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- INDEX (actor_id, created_at)

Indeks implisit pada PK dan setiap UNIQUE.

## jobs

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| kind | text | Tidak | — |  |
| params | jsonb | Tidak | — |  |
| state | text | Tidak | — |  |
| object_key | text | Ya | — |  |
| expires_at | timestamptz(3) | Ya | — |  |
| error_code | text | Ya | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- INDEX (owner_id, created_at)

Indeks implisit pada PK dan setiap UNIQUE.

## insight_reports

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| period_start | timestamptz(3) | Tidak | — |  |
| period_end | timestamptz(3) | Tidak | — |  |
| formula_version | text | Tidak | — |  |
| evidence | jsonb | Tidak | — |  |
| result | jsonb | Tidak | — |  |
| consent_at | timestamptz(3) | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- INDEX (owner_id, period_end)

Indeks implisit pada PK dan setiap UNIQUE.

## file_uploads

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| object_key | text | Tidak | — |  UNIQUE |
| kind | text | Tidak | — |  |
| mime | text | Tidak | — |  |
| bytes | bigint | Tidak | — |  |
| state | text | Tidak | — |  |
| expires_at | timestamptz(3) | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- INDEX (owner_id, state)

Indeks implisit pada PK dan setiap UNIQUE.

## idempotency_records

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| owner_id | uuid | Tidak | — | FK → users.id |
| endpoint | text | Tidak | — |  |
| key_hash | text | Tidak | — |  |
| body_hash | text | Tidak | — |  |
| response | jsonb | Tidak | — |  |
| expires_at | timestamptz(3) | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (owner_id, endpoint, key_hash)

Indeks implisit pada PK dan setiap UNIQUE.

## symbol_specs

| Kolom | PostgreSQL | NULL | Default | Batas dan relasi |
|---|---|---|---|---|
| id | uuid | Tidak | uuid() | PK |
| account_id | uuid | Tidak | — | FK → trading_accounts.id |
| symbol | text | Tidak | — |  |
| tick_size | numeric(38,16) | Tidak | — |  |
| tick_loss | numeric(38,16) | Tidak | — |  |
| volume_min | numeric(38,16) | Tidak | — |  |
| volume_max | numeric(38,16) | Tidak | — |  |
| volume_step | numeric(38,16) | Tidak | — |  |
| observed_at | timestamptz(3) | Tidak | — |  |
| created_at | timestamptz(3) | Tidak | now() |  |
| updated_at | timestamptz(3) | Tidak | @updatedAt |  |

- UNIQUE (account_id, symbol)

Indeks implisit pada PK dan setiap UNIQUE.
