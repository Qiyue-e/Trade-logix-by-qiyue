//+------------------------------------------------------------------+
//| TradeLogix.mq5                                                   |
//| Konektor hanya-baca. EA ini membaca histori, order, posisi, dan  |
//| nilai akun lalu mengirimkannya lewat HTTPS. Tidak ada fungsi     |
//| eksekusi order, impor DLL, atau pembacaan sandi broker.          |
//+------------------------------------------------------------------+
#property copyright "TradeLogix"
#property version   "1.10"
#property description "Konektor jurnal hanya-baca. Izinkan URL server di Tools > Options > Expert Advisors."
#property strict

input string InpServerUrl   = "https://tradelogix.example.org"; // Alamat TradeLogix (HTTPS)
input string InpPairingCode = "";                               // Kode pemasangan sekali pakai

#define EA_VERSION     "1.1.0"
#define TIMER_MS       250
#define HEARTBEAT_MS   5000
#define ACCOUNT_MS     1000
#define NORMAL_TIMEOUT 800
#define MAX_TIMEOUT    5000
#define MAX_OBJECTS    90
#define MAX_POSITIONS  60
#define MAX_BODY       200000
#define MAX_QUEUE      200
#define DAY            86400
#define BRIDGE_DIR     "TradeLogix\\bridge"
#define BRIDGE_TIMEOUT 8000

enum LinkState { LINK_IDLE, LINK_CLAIMED, LINK_READY, LINK_STOPPED };

struct Item { long seq; string key; string body; bool saved; };
struct History { bool active; bool server; string key; string stream; datetime from; datetime to; long cursor; long end; int index; int extra; bool extrasReady; };

LinkState g_link = LINK_IDLE;
string    g_dir, g_device, g_login_hash, g_base, g_message;
long      g_login = 0;
string    g_token = "", g_claim = "", g_last_code = "", g_server_state = "";
long      g_generation = 0, g_seq = 0, g_seq_ceiling = 0, g_token_at = 0, g_last_sync = 0, g_last_night = 0;
Item      g_queue[];
int       g_failures = 0, g_timeout = NORMAL_TIMEOUT;
ulong     g_retry_at = 0, g_heartbeat_at = 0, g_account_at = 0, g_poll_at = 0, g_reconcile_at = 0, g_spec_at = 0, g_draw_at = 0;
bool      g_dirty = false, g_gap = false, g_started = false;
long      g_gap_from = 0;
ulong     g_changed[], g_deleted[], g_sent[];
int       g_sent_at = 0;
datetime  g_watermark = 0;
ulong     g_order_ticket[];
string    g_order_sig[];
string    g_position_sig = "", g_account_sig = "";
History   g_history;
ulong     g_seen_in[], g_seen_out[], g_extra[];
int       g_latency = 0;
bool      g_bridge = false; // dijalankan oleh penghubung TradeLogix: HTTP diganti berkas di sandbox
long      g_bridge_id = 0;
int       g_bridge_miss = 0;

//--- Bantuan JSON dan waktu ------------------------------------------
string Esc(const string v)
  {
   string out = "";
   for(int i = 0; i < StringLen(v); i++)
     {
      ushort c = StringGetCharacter(v, i);
      if(c == '"' || c == '\\') out += "\\" + ShortToString(c);
      else if(c < 32) out += StringFormat("\\u%04x", c);
      else out += ShortToString(c);
     }
   return out;
  }
string Str(const string k, const string v) { return "\"" + k + "\":\"" + Esc(v) + "\""; }
string Num(const string k, const double v, const int digits = 8) { return "\"" + k + "\":\"" + DoubleToString(NormalizeDouble(v, digits), digits) + "\""; }
string Id(const string k, const ulong v)   { return "\"" + k + "\":\"" + StringFormat("%I64u", v) + "\""; }

string Iso(const long ms)
  {
   MqlDateTime t;
   TimeToStruct((datetime)(ms / 1000), t);
   return StringFormat("%04d-%02d-%02dT%02d:%02d:%02d.%03dZ", t.year, t.mon, t.day, t.hour, t.min, t.sec, (int)(ms % 1000));
  }
datetime ParseIso(const string iso)
  {
   string s = StringSubstr(iso, 0, 19);
   StringReplace(s, "-", ".");
   StringReplace(s, "T", " ");
   return StringToTime(s);
  }
string Field(const string json, const string key)
  {
   int p = StringFind(json, "\"" + key + "\":");
   if(p < 0) return "";
   p += StringLen(key) + 3;
   if(StringGetCharacter(json, p) == '"')
     {
      int e = StringFind(json, "\"", p + 1);
      return e < 0 ? "" : StringSubstr(json, p + 1, e - p - 1);
     }
   int e = p;
   while(e < StringLen(json)) { ushort c = StringGetCharacter(json, e); if(c == ',' || c == '}') break; e++; }
   return StringSubstr(json, p, e - p);
  }
// Selisih jam server broker terhadap UTC saat ini, dibulatkan ke kelipatan 15 menit.
int  OffsetMin() { return (int)MathRound((double)(TimeTradeServer() - TimeGMT()) / 900.0) * 15; }
long NowMs()     { return (long)TimeGMT() * 1000; }
long ToUtcMs(const long broker_ms) { return broker_ms - (long)OffsetMin() * 60000; }

string Sha256(const string v)
  {
   uchar src[], key[], out[];
   int n = StringToCharArray(v, src, 0, WHOLE_ARRAY, CP_UTF8);
   if(n > 0) ArrayResize(src, n - 1);
   if(CryptEncode(CRYPT_HASH_SHA256, src, key, out) <= 0) return "";
   string hex = "";
   for(int i = 0; i < ArraySize(out); i++) hex += StringFormat("%02x", out[i]);
   return hex;
  }
string RandomKey()
  {
   string r = "";
   for(int i = 0; i < 6; i++) r += StringFormat("%04x", MathRand());
   return r + "-" + StringFormat("%I64d", (long)GetMicrosecondCount());
  }
void Push(ulong &list[], const ulong v) { int n = ArraySize(list); ArrayResize(list, n + 1, 256); list[n] = v; }
bool Has(const ulong &list[], const ulong v) { for(int i = ArraySize(list) - 1; i >= 0; i--) if(list[i] == v) return true; return false; }

//--- Penyimpanan lokal di sandbox MQL5/Files -------------------------
void SaveState()
  {
   int f = FileOpen(g_dir + "\\state.txt", FILE_WRITE | FILE_TXT | FILE_ANSI, 0, CP_UTF8);
   if(f == INVALID_HANDLE) return;
   FileWrite(f, "token=" + g_token);
   FileWrite(f, "claim=" + g_claim);
   FileWrite(f, "code=" + g_last_code);
   FileWrite(f, "generation=" + IntegerToString(g_generation));
   FileWrite(f, "seq=" + IntegerToString(g_seq_ceiling));
   FileWrite(f, "tokenAt=" + IntegerToString(g_token_at));
   FileWrite(f, "lastSync=" + IntegerToString(g_last_sync));
   FileWrite(f, "gapFrom=" + IntegerToString(g_gap_from));
   FileClose(f);
  }
void LoadState()
  {
   int f = FileOpen(g_dir + "\\state.txt", FILE_READ | FILE_TXT | FILE_ANSI, 0, CP_UTF8);
   if(f == INVALID_HANDLE) return;
   while(!FileIsEnding(f))
     {
      string line = FileReadString(f);
      int p = StringFind(line, "=");
      if(p < 0) continue;
      string k = StringSubstr(line, 0, p), v = StringSubstr(line, p + 1);
      if(k == "token") g_token = v;
      else if(k == "claim") g_claim = v;
      else if(k == "code") g_last_code = v;
      else if(k == "generation") g_generation = StringToInteger(v);
      else if(k == "seq") g_seq_ceiling = StringToInteger(v);
      else if(k == "tokenAt") g_token_at = StringToInteger(v);
      else if(k == "lastSync") g_last_sync = StringToInteger(v);
      else if(k == "gapFrom") g_gap_from = StringToInteger(v);
     }
   FileClose(f);
   g_seq = g_seq_ceiling;
   g_gap = g_gap_from > 0;
  }
string QueueFile(const long seq) { return g_dir + "\\q-" + StringFormat("%015I64d", seq) + ".json"; }
void SaveItem(Item &it)
  {
   if(it.saved) return;
   int f = FileOpen(QueueFile(it.seq), FILE_WRITE | FILE_BIN);
   if(f == INVALID_HANDLE) return;
   uchar bytes[];
   int n = StringToCharArray(it.key + "\n" + it.body, bytes, 0, WHOLE_ARRAY, CP_UTF8);
   FileWriteArray(f, bytes, 0, n - 1);
   FileClose(f);
   it.saved = true;
  }
void LoadQueue()
  {
   string name;
   long h = FileFindFirst(g_dir + "\\q-*.json", name);
   if(h == INVALID_HANDLE) return;
   do
     {
      int f = FileOpen(g_dir + "\\" + name, FILE_READ | FILE_BIN);
      if(f == INVALID_HANDLE) continue;
      uchar bytes[];
      FileReadArray(f, bytes);
      FileClose(f);
      string raw = CharArrayToString(bytes, 0, WHOLE_ARRAY, CP_UTF8);
      int p = StringFind(raw, "\n");
      long gen = StringToInteger(Field(raw, "generation"));
      if(p < 0 || gen != g_generation) { FileDelete(g_dir + "\\" + name); continue; }
      int n = ArraySize(g_queue);
      ArrayResize(g_queue, n + 1);
      g_queue[n].seq = StringToInteger(StringSubstr(name, 2, 15));
      g_queue[n].key = StringSubstr(raw, 0, p);
      g_queue[n].body = StringSubstr(raw, p + 1);
      g_queue[n].saved = true;
     }
   while(FileFindNext(h, name));
   FileFindClose(h);
   for(int i = 1; i < ArraySize(g_queue); i++) // urutkan menurut nomor urut
      for(int j = i; j > 0 && g_queue[j - 1].seq > g_queue[j].seq; j--) { Item t = g_queue[j]; g_queue[j] = g_queue[j - 1]; g_queue[j - 1] = t; }
  }
void PopQueue()
  {
   if(g_queue[0].saved) FileDelete(QueueFile(g_queue[0].seq));
   ArrayRemove(g_queue, 0, 1);
  }
void ClearQueue() { while(ArraySize(g_queue) > 0) PopQueue(); }

// Antrean penuh: catat awal celah, lalu isi lewat rekonsiliasi setelah koneksi pulih.
void MarkGap()
  {
   long at = (long)TimeGMT() - 600;
   if(g_gap_from == 0 || at < g_gap_from) g_gap_from = at;
   g_gap = true;
   SaveState();
  }
bool Enqueue(const string content, const string stream)
  {
   if(ArraySize(g_queue) >= MAX_QUEUE) { MarkGap(); return false; }
   g_seq++;
   if(g_seq > g_seq_ceiling) { g_seq_ceiling = g_seq + 100; SaveState(); } // nomor yang dipesan tidak dipakai ulang setelah terminal mati mendadak
   int n = ArraySize(g_queue);
   ArrayResize(g_queue, n + 1);
   g_queue[n].seq = g_seq;
   g_queue[n].key = RandomKey();
   g_queue[n].body = "{\"generation\":" + IntegerToString(g_generation) + ",\"seq\":" + IntegerToString(g_seq) + "," + Str("observedAt", Iso(NowMs())) + "," + Str("stream", stream) + content + "}";
   g_queue[n].saved = false;
   if(g_failures > 0) SaveItem(g_queue[n]);
   return true;
  }

//--- HTTP ------------------------------------------------------------
// Penghubung membaca req-*.txt dan membalas res-*.txt. Berkas diganti nama setelah lengkap supaya tidak terbaca separuh.
int BridgePost(const string path, const string body, const string key, const bool auth, string &resp, int &retry_after)
  {
   string id = StringFormat("%I64d-%I64d", (long)TimeLocal(), ++g_bridge_id), req = BRIDGE_DIR + "\\req-" + id, res = BRIDGE_DIR + "\\res-" + id + ".txt";
   string text = path + "\n" + key + "\n" + (auth ? g_token : "") + "\n" +
                 "trade=" + IntegerToString(AccountInfoInteger(ACCOUNT_TRADE_ALLOWED)) + ";offset=" + IntegerToString(OffsetMin()) + "\n" + body;
   uchar bytes[];
   int n = StringToCharArray(text, bytes, 0, WHOLE_ARRAY, CP_UTF8);
   ulong start = GetTickCount64();
   retry_after = 0;
   resp = "";
   int f = FileOpen(req + ".tmp", FILE_WRITE | FILE_BIN);
   if(f == INVALID_HANDLE) { g_message = "Penghubung tidak dapat dipakai."; return 0; }
   FileWriteArray(f, bytes, 0, n - 1);
   FileClose(f);
   if(!FileMove(req + ".tmp", 0, req + ".txt", FILE_REWRITE)) { FileDelete(req + ".tmp"); return 0; }
   while(!FileIsExist(res))
     {
      if(IsStopped() || GetTickCount64() - start > BRIDGE_TIMEOUT)
        {
         FileDelete(req + ".txt");
         g_message = "Penghubung belum menjawab. Data disimpan dan dikirim ulang.";
         // Penghubung sudah mati: salinan terminal ini tidak boleh tertinggal berjalan sendiri.
         if(++g_bridge_miss >= 10) TerminalClose(0);
         return 0;
        }
      Sleep(10);
     }
   f = FileOpen(res, FILE_READ | FILE_BIN);
   if(f == INVALID_HANDLE) return 0;
   uchar data[];
   FileReadArray(f, data);
   FileClose(f);
   FileDelete(res);
   g_latency = (int)(GetTickCount64() - start);
   g_bridge_miss = 0;
   string raw = CharArrayToString(data, 0, WHOLE_ARRAY, CP_UTF8);
   int a = StringFind(raw, "\n"), b = a < 0 ? -1 : StringFind(raw, "\n", a + 1);
   if(b < 0) return 0;
   retry_after = (int)StringToInteger(StringSubstr(raw, a + 1, b - a - 1));
   resp = StringSubstr(raw, b + 1);
   int code = (int)StringToInteger(StringSubstr(raw, 0, a));
   if(code == 0) g_message = "Server belum terjangkau. Data disimpan dan dikirim ulang.";
   return code;
  }
int Post(const string path, const string body, const string key, const bool auth, string &resp, int &retry_after)
  {
   if(g_bridge) return BridgePost(path, body, key, auth, resp, retry_after);
   char data[], result[];
   string head, headers = "Content-Type: application/json\r\n";
   if(auth) headers += "Authorization: Bearer " + g_token + "\r\n";
   if(key != "") headers += "Idempotency-Key: " + key + "\r\n";
   int n = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(n > 0) ArrayResize(data, n - 1);
   ulong start = GetTickCount64();
   ResetLastError();
   int code = WebRequest("POST", g_base + "/v1" + path, headers, g_timeout, data, result, head);
   int err = GetLastError();
   g_latency = (int)(GetTickCount64() - start);
   resp = CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8);
   retry_after = 0;
   if(code < 100 || code > 599)
     {
      if(err == 4014) g_message = "URL belum diizinkan. Tambahkan " + g_base + " di Tools > Options > Expert Advisors.";
      else g_message = "Server belum terjangkau (kode " + IntegerToString(err) + "). Data disimpan dan dikirim ulang.";
      g_timeout = MathMin(g_timeout * 2, MAX_TIMEOUT);
      return 0;
     }
   g_timeout = NORMAL_TIMEOUT;
   string lower = head;
   StringToLower(lower);
   int p = StringFind(lower, "retry-after:");
   if(p >= 0) retry_after = (int)StringToInteger(StringSubstr(lower, p + 12, 8));
   return code;
  }
void Backoff(const int retry_after)
  {
   g_failures++;
   double wait = MathMin(60.0, MathPow(2.0, MathMin(g_failures - 1, 6)));
   wait = wait * (0.8 + 0.4 * MathRand() / 32767.0);
   if(retry_after > 0) wait = MathMax(wait, (double)retry_after);
   g_retry_at = GetTickCount64() + (ulong)(wait * 1000);
   for(int i = 0; i < ArraySize(g_queue); i++) SaveItem(g_queue[i]);
  }
void Succeeded() { g_failures = 0; g_retry_at = 0; }
void StopLink(const string why)
  {
   g_link = LINK_STOPPED;
   g_message = why;
   g_token = "";
   ClearQueue();
   g_history.active = false;
   SaveState();
   Print("TradeLogix: ", why);
  }
// true bila respons sudah ditangani sebagai kegagalan umum.
bool HandleCommon(const int code, const string resp, const int retry_after)
  {
   if(code == 0 || code == 429 || code >= 500)
     {
      if(code != 0) g_message = "Server sibuk (" + IntegerToString(code) + "). Mencoba lagi.";
      Backoff(retry_after);
      return true;
     }
   if(code == 401) { StopLink("Akses dicabut atau kedaluwarsa. Buat kode baru di TradeLogix, lalu isi di input EA."); return true; }
   if(code == 409 && Field(resp, "code") == "STALE_GENERATION") { StopLink("Terminal lain sudah menggantikan koneksi akun ini."); return true; }
   return false;
  }

//--- Pemasangan ------------------------------------------------------
void Claim()
  {
   string mask = IntegerToString(g_login);
   mask = "***" + StringSubstr(mask, MathMax(0, StringLen(mask) - 3));
   bool hedging = AccountInfoInteger(ACCOUNT_MARGIN_MODE) == ACCOUNT_MARGIN_MODE_RETAIL_HEDGING;
   string code = InpPairingCode;
   StringTrimLeft(code);
   StringTrimRight(code);
   string body = "{" + Str("code", code) + "," + Str("device", g_device) + "," + Str("server", AccountInfoString(ACCOUNT_SERVER)) + "," + Str("loginMask", mask) + "," + Str("loginHash", g_login_hash) + "," +
                 Str("mode", hedging ? "hedging" : "netting") + "," + Str("currency", AccountInfoString(ACCOUNT_CURRENCY)) + "," + Str("eaVersion", EA_VERSION) + "," + Str("build", IntegerToString(TerminalInfoInteger(TERMINAL_BUILD))) + "}";
   string resp;
   int retry;
   int http = Post("/connector/claim", body, "", false, resp, retry);
   if(http == 200)
     {
      g_claim = Field(resp, "claimToken");
      g_last_code = code;
      g_link = LINK_CLAIMED;
      g_message = "Kode diterima. Buka TradeLogix dan setujui akun " + mask + ".";
      Succeeded();
      SaveState();
      return;
     }
   if(http == 0 || http == 429 || http >= 500) { Backoff(retry); return; }
   g_last_code = code;
   g_link = LINK_STOPPED;
   g_message = Field(resp, "message");
   SaveState();
  }
void PollToken()
  {
   string resp;
   int retry;
   int code = Post("/connector/token", "{" + Str("claimToken", g_claim) + "," + Str("device", g_device) + "}", "", false, resp, retry);
   if(code == 200)
     {
      g_token = Field(resp, "accessToken");
      g_generation = StringToInteger(Field(resp, "generation"));
      g_token_at = (long)TimeGMT();
      g_claim = "";
      g_seq = 0;
      g_seq_ceiling = 0;
      g_last_sync = 0;
      g_gap_from = 0;
      g_gap = false;
      ClearQueue();
      SaveState();
      BeginLive();
      return;
     }
   if(code == 409) return; // menunggu persetujuan
   if(code == 0 || code == 429 || code >= 500) { Backoff(retry); return; }
   g_claim = "";
   g_link = LINK_STOPPED;
   g_message = "Persetujuan ditolak atau kedaluwarsa. Buat kode baru di TradeLogix.";
   SaveState();
  }
void BeginLive()
  {
   g_link = LINK_READY;
   g_message = "Tersambung ke TradeLogix.";
   g_watermark = TimeTradeServer();
   g_dirty = true;
   g_heartbeat_at = 0;
   g_reconcile_at = GetTickCount64() + 900000;
   g_position_sig = "?";
   g_account_sig = "?";
   ArrayResize(g_order_ticket, 0);
   ArrayResize(g_order_sig, 0);
   g_last_night = (long)TimeTradeServer() / DAY;
   // Setelah terminal menyala lagi, isi celah dari titik lengkap terakhir dikurangi 10 menit.
   if(g_last_sync > 0) StartHistory((datetime)MathMax(g_last_sync - 600, (long)TimeGMT() - 30 * DAY), TimeGMT(), "reconcile", false);
  }
void Rotate()
  {
   string resp;
   int retry;
   int code = Post("/connector/rotate", "{" + Str("device", g_device) + "}", RandomKey(), true, resp, retry);
   if(HandleCommon(code, resp, retry)) return;
   if(code == 200) g_token = Field(resp, "accessToken");
   g_token_at = (long)TimeGMT();
   SaveState();
  }

//--- Heartbeat -------------------------------------------------------
void Heartbeat()
  {
   bool connected = (bool)TerminalInfoInteger(TERMINAL_CONNECTED);
   string body = "{\"generation\":" + IntegerToString(g_generation) + ",\"connected\":" + (connected ? "true" : "false") + "," + Str("observedAt", Iso(NowMs())) + "," + Str("loginHash", g_login_hash) + "}";
   string resp;
   int retry;
   int code = Post("/connector/heartbeat", body, RandomKey(), true, resp, retry);
   if(HandleCommon(code, resp, retry) || code != 200) return;
   Succeeded();
   g_server_state = Field(resp, "state");
   g_message = g_server_state == "review" ? "Perlu diperiksa. Buka TradeLogix untuk melihat penyebabnya." : "Tersambung ke TradeLogix.";
   // Satu-satunya perintah yang dikenali adalah membaca ulang histori.
   if(Field(resp, "command") == "resync")
     {
      string from = Field(resp, "from"), to = Field(resp, "to");
      if(!(g_history.active && g_history.server && g_history.key == from + to)) StartHistory(ParseIso(from), ParseIso(to), "history", true, from, to);
     }
   if(g_gap && !g_history.active && ArraySize(g_queue) == 0)
     {
      StartHistory((datetime)g_gap_from, TimeGMT(), "reconcile", false);
      g_gap = false;
      g_gap_from = 0;
      SaveState();
     }
  }

//--- Pembacaan data --------------------------------------------------
string DealKind(const long type)
  {
   switch((int)type)
     {
      case DEAL_TYPE_BUY: return "buy";
      case DEAL_TYPE_SELL: return "sell";
      case DEAL_TYPE_BALANCE: return "balance";
      case DEAL_TYPE_CREDIT: return "credit";
      case DEAL_TYPE_CHARGE: return "charge";
      case DEAL_TYPE_CORRECTION: return "correction";
      case DEAL_TYPE_BONUS: return "bonus";
      case DEAL_TYPE_COMMISSION: return "commission";
      case DEAL_TYPE_COMMISSION_DAILY: return "commission_daily";
      case DEAL_TYPE_COMMISSION_MONTHLY: return "commission_monthly";
      case DEAL_TYPE_COMMISSION_AGENT_DAILY: return "commission_agent_daily";
      case DEAL_TYPE_COMMISSION_AGENT_MONTHLY: return "commission_agent_monthly";
      case DEAL_TYPE_INTEREST: return "interest";
      case DEAL_TYPE_BUY_CANCELED: return "buy_canceled";
      case DEAL_TYPE_SELL_CANCELED: return "sell_canceled";
      case DEAL_DIVIDEND: return "dividend";
      case DEAL_DIVIDEND_FRANKED: return "dividend_franked";
      case DEAL_TAX: return "tax";
     }
   return "other";
  }
string DealJson(const ulong t)
  {
   long type = HistoryDealGetInteger(t, DEAL_TYPE), time_ms = HistoryDealGetInteger(t, DEAL_TIME_MSC);
   bool trade = type == DEAL_TYPE_BUY || type == DEAL_TYPE_SELL || type == DEAL_TYPE_BUY_CANCELED || type == DEAL_TYPE_SELL_CANCELED;
   string s = "{" + Id("ticket", t) + "," + Str("kind", DealKind(type)) + "," + Num("profit", HistoryDealGetDouble(t, DEAL_PROFIT)) + "," + Num("commission", HistoryDealGetDouble(t, DEAL_COMMISSION)) + "," +
              Num("swap", HistoryDealGetDouble(t, DEAL_SWAP)) + "," + Num("fee", HistoryDealGetDouble(t, DEAL_FEE)) + "," + Str("brokerTimeMs", IntegerToString(time_ms)) + ",\"revision\":1";
   // Offset saat ini hanya pasti untuk transaksi baru. Untuk histori lama, server memakai aturan waktu pilihan pemilik.
   if(time_ms / 1000 >= (long)TimeTradeServer() - DAY) s += ",\"offsetMin\":" + IntegerToString(OffsetMin());
   if(trade)
     {
      long entry = HistoryDealGetInteger(t, DEAL_ENTRY);
      double volume = HistoryDealGetDouble(t, DEAL_VOLUME);
      s += "," + Str("entry", entry == DEAL_ENTRY_IN ? "IN" : entry == DEAL_ENTRY_OUT ? "OUT" : entry == DEAL_ENTRY_INOUT ? "INOUT" : "OUT_BY");
      s += "," + Str("side", type == DEAL_TYPE_BUY || type == DEAL_TYPE_BUY_CANCELED ? "buy" : "sell") + "," + Str("symbol", HistoryDealGetString(t, DEAL_SYMBOL)) + "," + Num("price", HistoryDealGetDouble(t, DEAL_PRICE));
      if(volume > 0) s += "," + Num("volume", volume);
      double sl = HistoryDealGetDouble(t, DEAL_SL), tp = HistoryDealGetDouble(t, DEAL_TP);
      if(sl > 0) s += "," + Num("sl", sl);
      if(tp > 0) s += "," + Num("tp", tp);
     }
   ulong order = (ulong)HistoryDealGetInteger(t, DEAL_ORDER), pos = (ulong)HistoryDealGetInteger(t, DEAL_POSITION_ID), magic = (ulong)HistoryDealGetInteger(t, DEAL_MAGIC);
   if(order > 0) s += "," + Id("orderTicket", order);
   if(pos > 0) s += "," + Id("positionRef", pos);
   if(magic > 0) s += "," + Id("magic", magic);
   string comment = HistoryDealGetString(t, DEAL_COMMENT);
   if(comment != "") s += "," + Str("comment", comment);
   return s + "}";
  }
string OrderKind(const long type)
  {
   string k = EnumToString((ENUM_ORDER_TYPE)type);
   StringReplace(k, "ORDER_TYPE_", "");
   StringToLower(k);
   return k;
  }
string OrderState(const long state)
  {
   if(state == ORDER_STATE_FILLED) return "filled";
   if(state == ORDER_STATE_CANCELED) return "canceled";
   if(state == ORDER_STATE_REJECTED) return "rejected";
   if(state == ORDER_STATE_EXPIRED) return "expired";
   return "placed";
  }
bool IsBuy(const long t) { return t == ORDER_TYPE_BUY || t == ORDER_TYPE_BUY_LIMIT || t == ORDER_TYPE_BUY_STOP || t == ORDER_TYPE_BUY_STOP_LIMIT; }
string OrderJson(const ulong t, const long type, const long state, const string symbol, const double lot, const double remaining, const double price, const double sl, const double tp, const long placed, const long ended, const ulong pos, const ulong magic, const string comment)
  {
   if(lot <= 0) return "";
   string s = "{" + Id("ticket", t) + "," + Str("symbol", symbol) + "," + Str("kind", OrderKind(type)) + "," + Str("side", IsBuy(type) ? "buy" : "sell") + "," + Str("state", OrderState(state)) + "," + Num("lot", lot) + "," + Num("remaining", remaining) + "," + Num("price", price) + "," + Str("placedAt", Iso(ToUtcMs(placed)));
   if(ended > 0) s += "," + Str("endedAt", Iso(ToUtcMs(ended)));
   if(sl > 0) s += "," + Num("sl", sl);
   if(tp > 0) s += "," + Num("tp", tp);
   if(pos > 0) s += "," + Id("positionRef", pos);
   if(magic > 0) s += "," + Id("magic", magic);
   if(comment != "") s += "," + Str("comment", comment);
   return s + "}";
  }
string HistoryOrderJson(const ulong t)
  {
   return OrderJson(t, HistoryOrderGetInteger(t, ORDER_TYPE), HistoryOrderGetInteger(t, ORDER_STATE), HistoryOrderGetString(t, ORDER_SYMBOL), HistoryOrderGetDouble(t, ORDER_VOLUME_INITIAL), HistoryOrderGetDouble(t, ORDER_VOLUME_CURRENT), HistoryOrderGetDouble(t, ORDER_PRICE_OPEN),
                    HistoryOrderGetDouble(t, ORDER_SL), HistoryOrderGetDouble(t, ORDER_TP), HistoryOrderGetInteger(t, ORDER_TIME_SETUP_MSC), HistoryOrderGetInteger(t, ORDER_TIME_DONE_MSC), (ulong)HistoryOrderGetInteger(t, ORDER_POSITION_ID), (ulong)HistoryOrderGetInteger(t, ORDER_MAGIC), HistoryOrderGetString(t, ORDER_COMMENT));
  }
// Order aktif harus sudah dipilih lewat OrderGetTicket.
string ActiveOrderJson(const ulong t)
  {
   return OrderJson(t, OrderGetInteger(ORDER_TYPE), OrderGetInteger(ORDER_STATE), OrderGetString(ORDER_SYMBOL), OrderGetDouble(ORDER_VOLUME_INITIAL), OrderGetDouble(ORDER_VOLUME_CURRENT), OrderGetDouble(ORDER_PRICE_OPEN),
                    OrderGetDouble(ORDER_SL), OrderGetDouble(ORDER_TP), OrderGetInteger(ORDER_TIME_SETUP_MSC), 0, (ulong)OrderGetInteger(ORDER_POSITION_ID), (ulong)OrderGetInteger(ORDER_MAGIC), OrderGetString(ORDER_COMMENT));
  }
string PositionJson(const string observed)
  {
   double sl = PositionGetDouble(POSITION_SL), tp = PositionGetDouble(POSITION_TP);
   string s = "{" + Id("positionRef", (ulong)PositionGetInteger(POSITION_IDENTIFIER)) + "," + Id("ticket", (ulong)PositionGetInteger(POSITION_TICKET)) + "," + Str("symbol", PositionGetString(POSITION_SYMBOL)) + "," +
              Str("side", PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? "buy" : "sell") + "," + Num("volume", PositionGetDouble(POSITION_VOLUME)) + "," + Num("entryPrice", PositionGetDouble(POSITION_PRICE_OPEN)) + "," + Num("price", PositionGetDouble(POSITION_PRICE_CURRENT)) + "," +
              Num("floating", PositionGetDouble(POSITION_PROFIT)) + "," + Num("swap", PositionGetDouble(POSITION_SWAP)) + "," + Str("openedAt", Iso(ToUtcMs(PositionGetInteger(POSITION_TIME_MSC)))) + "," + Str("observedAt", observed);
   if(sl > 0) s += "," + Num("sl", sl);
   if(tp > 0) s += "," + Num("tp", tp);
   return s + "}";
  }
string SnapshotJson()
  {
   return ",\"snapshots\":[{" + Str("observedAt", Iso(NowMs())) + "," + Str("currency", AccountInfoString(ACCOUNT_CURRENCY)) + "," + Num("balance", AccountInfoDouble(ACCOUNT_BALANCE)) + "," + Num("equity", AccountInfoDouble(ACCOUNT_EQUITY)) + "," +
          Num("floating", AccountInfoDouble(ACCOUNT_PROFIT)) + "," + Num("credit", AccountInfoDouble(ACCOUNT_CREDIT)) + "}]";
  }
// Lebih dari MAX_POSITIONS dikirim bertahap tanpa penanda lengkap; server menutupnya dari deal.
int g_position_page = 0;
string PositionsJson()
  {
   int total = PositionsTotal(), first = 0, count = 0;
   bool complete = total <= MAX_POSITIONS;
   if(!complete) { first = g_position_page * MAX_POSITIONS; if(first >= total) { first = 0; g_position_page = 0; } g_position_page++; }
   string s = "", observed = Iso(NowMs());
   for(int i = first; i < total && count < MAX_POSITIONS; i++)
     {
      if(PositionGetTicket(i) == 0) { complete = false; continue; }
      s += (s == "" ? "" : ",") + PositionJson(observed);
      count++;
     }
   if(PositionsTotal() != total) complete = false;
   return ",\"positions\":[" + s + "]" + (complete ? ",\"completePositions\":true" : "");
  }
string SpecsJson()
  {
   string done = "|", s = "";
   int count = 0;
   for(int i = 0; i < PositionsTotal() + OrdersTotal() && count < 20; i++)
     {
      string sym;
      if(i < PositionsTotal()) sym = PositionGetSymbol(i);
      else { if(OrderGetTicket(i - PositionsTotal()) == 0) continue; sym = OrderGetString(ORDER_SYMBOL); }
      if(sym == "" || StringFind(done, "|" + sym + "|") >= 0) continue;
      done += sym + "|";
      double size = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_SIZE), loss = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_VALUE_LOSS), vmin = SymbolInfoDouble(sym, SYMBOL_VOLUME_MIN), vmax = SymbolInfoDouble(sym, SYMBOL_VOLUME_MAX), step = SymbolInfoDouble(sym, SYMBOL_VOLUME_STEP);
      if(size <= 0 || loss <= 0.000000005 || vmin <= 0 || vmax <= 0 || step <= 0) continue;
      s += (s == "" ? "{" : ",{") + Str("symbol", sym) + "," + Num("tickSize", size, 10) + "," + Num("tickLoss", loss) + "," + Num("volumeMin", vmin) + "," + Num("volumeMax", vmax) + "," + Num("volumeStep", step) + "," + Str("observedAt", Iso(NowMs())) + "}";
      count++;
     }
   return s == "" ? "" : ",\"symbolSpecs\":[" + s + "]";
  }

//--- Perubahan terbaru -----------------------------------------------
void Remember(const ulong t)
  {
   if(ArraySize(g_sent) < 4096) { Push(g_sent, t); return; }
   g_sent[g_sent_at] = t;
   g_sent_at = (g_sent_at + 1) % 4096;
  }
void BuildLive()
  {
   ulong now = GetTickCount64();
   bool due = now >= g_account_at;
   if(!g_dirty && !due) return;
   if(!TerminalInfoInteger(TERMINAL_CONNECTED) || TimeTradeServer() == 0) return;

   int objects = 0;
   string deals = "", removed = "", orders = "", gone = "", content = "";
   bool more = false;
   if(g_dirty)
     {
      g_dirty = false;
      ulong tickets[];
      if(HistorySelect(g_watermark - 600, TimeTradeServer() + DAY))
         for(int i = 0; i < HistoryDealsTotal(); i++)
           {
            ulong t = HistoryDealGetTicket(i);
            if(t > 0 && !Has(g_sent, t) && !Has(g_changed, t)) Push(tickets, t);
           }
      for(int i = 0; i < ArraySize(g_changed); i++) Push(tickets, g_changed[i]);
      ArrayResize(g_changed, 0);
      for(int i = 0; i < ArraySize(tickets); i++)
        {
         ulong t = tickets[i];
         if(objects >= MAX_OBJECTS - 40) { Push(g_changed, t); more = true; continue; }
         if(!HistoryDealSelect(t)) { Push(g_deleted, t); continue; }
         deals += (deals == "" ? "" : ",") + DealJson(t);
         g_watermark = (datetime)MathMax((long)g_watermark, HistoryDealGetInteger(t, DEAL_TIME));
         Remember(t);
         objects++;
        }
      for(int i = 0; i < ArraySize(g_deleted) && objects < MAX_OBJECTS - 40; i++) { removed += (removed == "" ? "\"" : ",\"") + StringFormat("%I64u", g_deleted[i]) + "\""; objects++; }
      ArrayResize(g_deleted, 0);
     }

   // Bandingkan order aktif dengan pembacaan sebelumnya.
   ulong current[];
   for(int i = 0; i < OrdersTotal(); i++)
     {
      ulong t = OrderGetTicket(i);
      if(t == 0) continue;
      Push(current, t);
      string json = ActiveOrderJson(t);
      int at = -1;
      for(int j = 0; j < ArraySize(g_order_ticket); j++) if(g_order_ticket[j] == t) { at = j; break; }
      if(json == "" || (at >= 0 && g_order_sig[at] == json)) continue;
      if(objects >= MAX_OBJECTS - 30) { more = true; continue; }
      orders += (orders == "" ? "" : ",") + json;
      objects++;
      if(at < 0) { at = ArraySize(g_order_ticket); ArrayResize(g_order_ticket, at + 1); ArrayResize(g_order_sig, at + 1); }
      g_order_ticket[at] = t;
      g_order_sig[at] = json;
     }
   for(int j = ArraySize(g_order_ticket) - 1; j >= 0; j--)
     {
      ulong t = g_order_ticket[j];
      if(Has(current, t)) continue;
      if(objects >= MAX_OBJECTS - 25) { more = true; break; }
      string json = HistoryOrderSelect(t) ? HistoryOrderJson(t) : "";
      if(json != "") orders += (orders == "" ? "" : ",") + json;
      else gone += (gone == "" ? "\"" : ",\"") + StringFormat("%I64u", t) + "\"";
      objects++;
      ArrayRemove(g_order_ticket, j, 1);
      ArrayRemove(g_order_sig, j, 1);
     }
   if(deals != "") content += ",\"deals\":[" + deals + "]";
   if(removed != "") content += ",\"removedDealTickets\":[" + removed + "]";
   if(orders != "") content += ",\"orders\":[" + orders + "]";
   if(gone != "") content += ",\"removedOrderTickets\":[" + gone + "]";
   if(more) g_dirty = true;

   // Nilai akun digabung paling sering sekali per detik dan tidak menumpuk saat koneksi terputus.
   if(due && ArraySize(g_queue) < 3)
     {
      g_account_at = now + ACCOUNT_MS;
      string account = SnapshotSignature(), positions = PositionSignature();
      if(positions != g_position_sig && objects + MathMin(PositionsTotal(), MAX_POSITIONS) + 1 <= 100) { content += PositionsJson(); objects += MathMin(PositionsTotal(), MAX_POSITIONS); g_position_sig = positions; }
      if(account != g_account_sig) { content += SnapshotJson(); objects++; g_account_sig = account; }
      if(now >= g_spec_at && objects <= 80) { content += SpecsJson(); g_spec_at = now + 3600000; }
     }
   if(content == "") return;
   if(StringFind(content, "\"deals\"") >= 0) g_spec_at = 0; // simbol baru membawa spesifikasinya pada putaran berikut
   Enqueue(content, "live");
  }
string SnapshotSignature() { return DoubleToString(AccountInfoDouble(ACCOUNT_BALANCE), 2) + "/" + DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY), 2) + "/" + DoubleToString(AccountInfoDouble(ACCOUNT_CREDIT), 2); }
string PositionSignature()
  {
   string s = "";
   for(int i = 0; i < PositionsTotal(); i++)
     {
      ulong t = PositionGetTicket(i);
      if(t > 0) s += StringFormat("%I64u:%.8f:%.8f:%.8f:%.2f:%.2f;", t, PositionGetDouble(POSITION_VOLUME), PositionGetDouble(POSITION_SL), PositionGetDouble(POSITION_TP), PositionGetDouble(POSITION_PROFIT), PositionGetDouble(POSITION_SWAP));
     }
   return s;
  }

//--- Histori dan rekonsiliasi ----------------------------------------
string g_range_from = "", g_range_to = "";
void StartHistory(const datetime from_utc, const datetime to_utc, const string stream, const bool server, const string from_iso = "", const string to_iso = "")
  {
   int offset = OffsetMin() * 60;
   g_history.active = true;
   g_history.server = server;
   g_history.key = from_iso + to_iso;
   g_history.stream = stream;
   g_history.from = from_utc;
   g_history.to = to_utc;
   g_range_from = from_iso != "" ? from_iso : Iso((long)from_utc * 1000);
   g_range_to = to_iso != "" ? to_iso : Iso((long)to_utc * 1000);
   // Satu jam tambahan menutup pergantian DST di masa lalu.
   g_history.cursor = MathMax(0, (long)from_utc + offset - 3600);
   g_history.end = (long)to_utc >= (long)TimeGMT() - 3600 ? (long)TimeTradeServer() + 3600 : (long)to_utc + offset + 3600;
   g_history.index = 0;
   g_history.extra = 0;
   g_history.extrasReady = false;
   ArrayResize(g_seen_in, 0);
   ArrayResize(g_seen_out, 0);
   ArrayResize(g_extra, 0);
  }
string RangeJson() { return "," + Str("rangeFrom", g_range_from) + "," + Str("rangeTo", g_range_to); }
void EnqueueHistory(const string deals, const string orders)
  {
   Enqueue(RangeJson() + (deals == "" ? "" : ",\"deals\":[" + deals + "]") + (orders == "" ? "" : ",\"orders\":[" + orders + "]"), g_history.stream);
  }
// Kirim satu potongan setiap kali antrean kosong, sehingga perubahan terbaru selalu didahulukan.
void BuildHistory()
  {
   if(!g_history.active || ArraySize(g_queue) > 0 || !TerminalInfoInteger(TERMINAL_CONNECTED)) return;
   for(int days = 0; days < 30 && g_history.cursor < g_history.end; days++)
     {
      long until = MathMin(g_history.cursor + DAY, g_history.end);
      if(!HistorySelect((datetime)g_history.cursor, (datetime)(until - 1))) return;
      int nd = HistoryDealsTotal(), total = nd + HistoryOrdersTotal(), objects = 0;
      string deals = "", orders = "";
      while(g_history.index < total && objects < MAX_OBJECTS && StringLen(deals) + StringLen(orders) < MAX_BODY)
        {
         int i = g_history.index++;
         if(i < nd)
           {
            ulong t = HistoryDealGetTicket(i);
            if(t == 0) continue;
            deals += (deals == "" ? "" : ",") + DealJson(t);
            ulong pos = (ulong)HistoryDealGetInteger(t, DEAL_POSITION_ID);
            if(pos > 0) { if(HistoryDealGetInteger(t, DEAL_ENTRY) == DEAL_ENTRY_IN) Push(g_seen_in, pos); else Push(g_seen_out, pos); }
           }
         else
           {
            ulong t = HistoryOrderGetTicket(i - nd);
            string json = t > 0 ? HistoryOrderJson(t) : "";
            if(json == "") continue;
            orders += (orders == "" ? "" : ",") + json;
           }
         objects++;
        }
      if(g_history.index >= total) { g_history.cursor = until; g_history.index = 0; }
      if(objects > 0) { EnqueueHistory(deals, orders); return; }
     }
   if(g_history.cursor < g_history.end) return;

   // Posisi yang dibuka sebelum jendela: ambil pembukanya supaya trade tidak menjadi parsial.
   if(!g_history.extrasReady)
     {
      if(ArraySize(g_seen_in) > 1) ArraySort(g_seen_in);
      for(int i = 0; i < ArraySize(g_seen_out); i++)
        {
         ulong pos = g_seen_out[i];
         int at = ArraySize(g_seen_in) > 0 ? ArrayBsearch(g_seen_in, pos) : -1;
         if((at < 0 || g_seen_in[at] != pos) && !Has(g_extra, pos)) Push(g_extra, pos);
        }
      for(int i = 0; i < PositionsTotal(); i++)
         if(PositionGetTicket(i) > 0) { ulong pos = (ulong)PositionGetInteger(POSITION_IDENTIFIER); if(!Has(g_extra, pos)) Push(g_extra, pos); }
      g_history.extrasReady = true;
     }
   string deals = "";
   int objects = 0;
   while(g_history.extra < ArraySize(g_extra) && objects < MAX_OBJECTS - 40)
     {
      if(HistorySelectByPosition((long)g_extra[g_history.extra]))
         for(int i = 0; i < HistoryDealsTotal() && objects < 100; i++)
           {
            ulong t = HistoryDealGetTicket(i);
            if(t == 0) continue;
            deals += (deals == "" ? "" : ",") + DealJson(t);
            objects++;
           }
      g_history.extra++;
     }
   if(objects > 0) { EnqueueHistory(deals, ""); return; }

   // Penutup hanya dikirim setelah semua perubahan terbaru diakui, supaya saldo dan buku besar sebanding.
   if(g_dirty) return;
   string content = RangeJson() + ",\"lastChunk\":true" + SnapshotJson() + PositionsJson();
   if(!Enqueue(content, g_history.stream)) return;
   g_history.active = false;
   g_last_sync = MathMax(g_last_sync, (long)g_history.to);
   SaveState();
  }
void Schedule()
  {
   if(g_history.active) return;
   long day = (long)TimeTradeServer() / DAY;
   if(day != g_last_night) { g_last_night = day; StartHistory(TimeGMT() - 30 * DAY, TimeGMT(), "reconcile", false); return; }
   if(GetTickCount64() >= g_reconcile_at) { g_reconcile_at = GetTickCount64() + 900000; StartHistory(TimeGMT() - DAY, TimeGMT(), "reconcile", false); }
  }

void SendNext()
  {
   if(ArraySize(g_queue) == 0) return;
   string resp;
   int retry;
   int code = Post("/connector/batches", g_queue[0].body, g_queue[0].key, true, resp, retry);
   if(HandleCommon(code, resp, retry)) return;
   if(code != 202)
     {
      // Batch yang ditolak permanen tidak boleh menahan data berikutnya. Celahnya diisi lewat rekonsiliasi.
      Print("TradeLogix: batch ditolak (", code, " ", Field(resp, "code"), ")");
      MarkGap();
     }
   Succeeded();
   PopQueue();
  }

//--- Peristiwa terminal ----------------------------------------------
void Draw()
  {
   if(GetTickCount64() < g_draw_at) return;
   g_draw_at = GetTickCount64() + 1000;
   string s = "TradeLogix " + EA_VERSION + " (hanya baca)\n" + g_message;
   if(g_link == LINK_READY) s += "\nAntrean: " + IntegerToString(ArraySize(g_queue)) + "   Respons: " + IntegerToString(g_latency) + " ms" + (g_history.active ? "\nMencocokkan histori sampai " + TimeToString((datetime)g_history.cursor, TIME_DATE) : "");
   Comment(s);
  }
int OnInit()
  {
   if(MQLInfoInteger(MQL_TESTER)) { Print("TradeLogix: WebRequest tidak tersedia di Strategy Tester."); return INIT_FAILED; }
   g_base = InpServerUrl;
   StringTrimLeft(g_base);
   StringTrimRight(g_base);
   while(StringLen(g_base) > 0 && StringGetCharacter(g_base, StringLen(g_base) - 1) == '/') g_base = StringSubstr(g_base, 0, StringLen(g_base) - 1);
   g_bridge = g_base == "bridge";
   if(g_bridge) { FolderCreate("TradeLogix"); FolderCreate(BRIDGE_DIR); }
   bool local = g_bridge || StringFind(g_base, "http://localhost") == 0 || StringFind(g_base, "http://127.0.0.1") == 0;
   if(StringFind(g_base, "https://") != 0 && !local) { Alert("TradeLogix: alamat server wajib memakai https://"); return INIT_PARAMETERS_INCORRECT; }
   MathSrand((int)(GetTickCount64() ^ (ulong)TimeLocal()));
   g_history.active = false;
   g_started = false;
   g_message = "Menunggu akun trading terhubung.";
   EventSetMillisecondTimer(TIMER_MS);
   return INIT_SUCCEEDED;
  }
bool Start()
  {
   g_login = AccountInfoInteger(ACCOUNT_LOGIN);
   if(g_login == 0 || !TerminalInfoInteger(TERMINAL_CONNECTED) || TimeTradeServer() == 0) return false;
   g_login_hash = Sha256(AccountInfoString(ACCOUNT_SERVER) + "|" + IntegerToString(g_login));
   g_device = StringSubstr(Sha256(TerminalInfoString(TERMINAL_DATA_PATH) + "|" + TerminalInfoString(TERMINAL_CPU_NAME)), 0, 32);
   g_dir = "TradeLogix\\" + StringSubstr(g_login_hash, 0, 16);
   FolderCreate("TradeLogix");
   FolderCreate(g_dir);
   LoadState();
   string code = InpPairingCode;
   StringTrimLeft(code);
   StringTrimRight(code);
   bool fresh = code != "" && code != g_last_code;
   if(fresh) g_link = LINK_IDLE;
   else if(g_token != "") { LoadQueue(); BeginLive(); }
   else if(g_claim != "") { g_link = LINK_CLAIMED; g_message = "Menunggu persetujuan di TradeLogix."; }
   else { g_link = LINK_STOPPED; g_message = "Buat kode di halaman Hubungkan MT5, lalu isi di input EA."; }
   g_started = true;
   return true;
  }
void OnDeinit(const int reason)
  {
   EventKillTimer();
   for(int i = 0; i < ArraySize(g_queue); i++) SaveItem(g_queue[i]);
   if(g_started) SaveState();
   Comment("");
  }
void OnTimer()
  {
   Draw();
   if(!g_started && !Start()) return;
   if(AccountInfoInteger(ACCOUNT_LOGIN) != g_login) { g_message = "Akun terminal berganti. Pasang EA untuk akun ini secara terpisah."; g_link = LINK_STOPPED; return; }
   ulong now = GetTickCount64();
   if(g_link == LINK_STOPPED) return;
   if(g_link == LINK_READY) { BuildLive(); Schedule(); BuildHistory(); }
   if(now < g_retry_at) return;
   // WebRequest sinkron, jadi paling banyak satu permintaan per putaran.
   if(g_link == LINK_IDLE) { Claim(); return; }
   if(g_link == LINK_CLAIMED) { if(now >= g_poll_at) { g_poll_at = now + 3000; PollToken(); } return; }
   if(now >= g_heartbeat_at) { g_heartbeat_at = now + HEARTBEAT_MS; Heartbeat(); return; }
   if((long)TimeGMT() - g_token_at > 7 * DAY) { Rotate(); return; }
   SendNext();
  }
// Hanya mencatat apa yang berubah. Tidak ada HTTP atau pemindaian histori di sini.
void OnTradeTransaction(const MqlTradeTransaction &trans, const MqlTradeRequest &request, const MqlTradeResult &result)
  {
   if(trans.type == TRADE_TRANSACTION_DEAL_UPDATE && trans.deal > 0) Push(g_changed, trans.deal);
   if(trans.type == TRADE_TRANSACTION_DEAL_DELETE && trans.deal > 0) Push(g_deleted, trans.deal);
   if(trans.type == TRADE_TRANSACTION_POSITION) g_position_sig = "?";
   g_dirty = true;
  }
void OnTick() {}
