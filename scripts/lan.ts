import { networkInterfaces } from "node:os"

type Nets = ReturnType<typeof networkInterfaces>
const VIRTUAL_MAC = /^(0a:00:27|08:00:27|00:50:56|00:0c:29|00:15:5d|02:42)/i
const VIRTUAL_NAME = /virtual|vethernet|vmware|docker|warp|tailscale|vpn|wsl|loopback/i
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/

/** Alamat komputer ini di jaringan rumah, Wi-Fi lebih dulu. Adaptor mesin virtual dan VPN dilewati karena HP tidak bisa menjangkaunya. */
export function lanAddresses(nets: Nets = networkInterfaces()): string[] {
  return Object.entries(nets)
    .flatMap(([name, list]) => (list ?? []).filter((x) => x.family === "IPv4" && !x.internal && PRIVATE.test(x.address) && !VIRTUAL_MAC.test(x.mac) && !VIRTUAL_NAME.test(name)).map((x) => ({ wifi: /wi-?fi|wlan|wireless/i.test(name), address: x.address })))
    .sort((a, b) => Number(b.wifi) - Number(a.wifi)).map((x) => x.address)
}
