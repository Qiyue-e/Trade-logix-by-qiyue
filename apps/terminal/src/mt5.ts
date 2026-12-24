import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

export type Launch = { dir: string; login: string; password: string; server: string; symbol: string; code: string }
export type Running = { stop: () => void; exited: Promise<void> }
/** Menjalankan satu terminal. Uji memakai terminal tiruan dengan bentuk yang sama. */
export type Runner = { servers: () => string[]; start: (l: Launch) => Running; sweep: (base: string) => void }

const powershell = (script: string, env: Record<string, string>) =>
  spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { env: { ...process.env, ...env }, windowsHide: true, timeout: 20_000 })

/** Folder data MT5 milik pengguna. Hanya daftar server dan nama folder server yang dibaca. */
function dataDirs(): string[] {
  const root = join(process.env.APPDATA ?? "", "MetaQuotes", "Terminal")
  return existsSync(root) ? readdirSync(root).map((d) => join(root, d)).filter((d) => existsSync(join(d, "config", "servers.dat"))) : []
}

export function findTerminal(): string | null {
  const paths = [process.env.MT5_TERMINAL_PATH, join(process.env.ProgramFiles ?? "C:\\Program Files", "MetaTrader 5", "terminal64.exe")]
  return paths.find((p) => p && existsSync(p)) ?? null
}

export function mt5Runner(exe: string, ea: string): Runner {
  const size = (f: string) => statSync(f).size
  return {
    servers: () => [...new Set(dataDirs().flatMap((d) => (existsSync(join(d, "bases")) ? readdirSync(join(d, "bases"), { withFileTypes: true }).filter((x) => x.isDirectory() && !["Custom", "Default", "signals"].includes(x.name)).map((x) => x.name) : [])))].sort(),

    start(l) {
      for (const d of ["Config", "MQL5/Experts", "MQL5/Presets"]) mkdirSync(join(l.dir, d), { recursive: true })
      const target = join(l.dir, "terminal64.exe")
      if (!existsSync(target)) copyFileSync(exe, target)
      // Daftar alamat server terbaru berasal dari MT5 yang biasa dipakai di komputer ini.
      const lists = [join(l.dir, "Config", "servers.dat"), ...dataDirs().map((d) => join(d, "config", "servers.dat"))].filter(existsSync).sort((a, b) => size(b) - size(a))
      if (lists[0] && lists[0] !== join(l.dir, "Config", "servers.dat")) copyFileSync(lists[0], join(l.dir, "Config", "servers.dat"))
      copyFileSync(ea, join(l.dir, "MQL5", "Experts", "TradeLogix.ex5"))
      writeFileSync(join(l.dir, "MQL5", "Presets", "tradelogix.set"), `InpServerUrl=bridge\r\nInpPairingCode=${l.code}\r\n`)
      const ini = join(l.dir, "start.ini")
      writeFileSync(ini, [
        "[Common]", `Login=${l.login}`, `Password=${l.password}`, `Server=${l.server}`, "KeepPrivate=0", "NewsEnable=0", "CertInstall=0",
        "[Experts]", "Enabled=1", "AllowLiveTrading=0", "AllowDllImport=0", "Account=0", "Profile=0",
        "[StartUp]", "Expert=TradeLogix", "ExpertParameters=tradelogix.set", `Symbol=${l.symbol}`, "Period=H1", "",
      ].join("\r\n"), { mode: 0o600 })
      const forget = () => rmSync(ini, { force: true })
      // MT5 hanya menerima path berspasi bila tanda kutip berada setelah "/config:", jadi argumennya ditulis apa adanya.
      const child: ChildProcess = spawn(target, ["/portable", `/config:"${ini}"`], { cwd: l.dir, windowsHide: true, stdio: "ignore", windowsVerbatimArguments: true })
      // Berkas berisi kata sandi hanya dibaca saat terminal menyala.
      const timer = setTimeout(forget, 15_000)
      if (child.pid) hide(child.pid)
      const exited = new Promise<void>((ok) => { child.once("exit", () => ok()); child.once("error", () => ok()) }).then(() => { clearTimeout(timer); forget() })
      // Ditutup baik-baik supaya EA sempat menyimpan antreannya, lalu dipaksa bila tidak menurut.
      const stop = () => {
        if (!child.pid || child.exitCode !== null) return
        spawn("taskkill.exe", ["/PID", String(child.pid)], { windowsHide: true, stdio: "ignore" }).on("error", () => child.kill())
        const force = setTimeout(() => child.kill(), 4000)
        void exited.then(() => clearTimeout(force))
      }
      return { stop, exited }
    },

    /** Terminal yang tertinggal dari proses sebelumnya dihentikan. Hanya salinan di folder TradeLogix yang disentuh. */
    sweep(base) {
      if (!existsSync(base)) return
      powershell("Get-CimInstance Win32_Process -Filter \"Name='terminal64.exe'\" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($env:TL_BASE + '\\', 'OrdinalIgnoreCase') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }", { TL_BASE: base })
      for (const d of readdirSync(base)) rmSync(join(base, d, "start.ini"), { force: true })
    },
  }
}

/** MT5 mengabaikan permintaan awal untuk tersembunyi, jadi jendelanya disembunyikan setelah muncul. */
function hide(pid: number) {
  const script = `Add-Type -Name W -Namespace TL -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c);'
for ($i = 0; $i -lt 100; $i++) { $p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if (-not $p) { break }; if ($p.MainWindowHandle -ne 0) { [void][TL.W]::ShowWindow($p.MainWindowHandle, 0) }; Start-Sleep -Milliseconds 200 }`
  spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, stdio: "ignore" }).on("error", () => {})
}

/** Baca tambahan log terminal sejak posisi terakhir. */
export function logTail(dir: string) {
  const at = new Map<string, number>()
  const folder = join(dir, "logs")
  if (existsSync(folder)) for (const f of readdirSync(folder)) at.set(f, size0(join(folder, f)))
  return (): string => {
    if (!existsSync(folder)) return ""
    let out = ""
    for (const f of readdirSync(folder).filter((x) => /^\d{8}\.log$/.test(x)).sort()) {
      const from = at.get(f) ?? 0
      const buf = readFileSync(join(folder, f))
      const end = buf.length - (buf.length % 2)
      if (end > from) { out += buf.toString("utf16le", from, end); at.set(f, end) }
    }
    return out
  }
}
const size0 = (f: string) => { const n = statSync(f).size; return n - (n % 2) }
