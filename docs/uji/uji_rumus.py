"""Uji aritmetika ilustrasi PRD. Tidak memerlukan koneksi broker atau paket tambahan."""
from decimal import Decimal as D, ROUND_DOWN
import math
import statistics
import unittest
from datetime import datetime
from zoneinfo import ZoneInfo


def ringkasan(data):
    n = len(data)
    profit = sum(x for x in data if x > 0)
    rugi = -sum(x for x in data if x < 0)
    return (sum(data) / n if n else None,
            100 * sum(x > 0 for x in data) / n if n else None,
            profit / rugi if rugi else None)


def rasio(r):
    if len(r) < 30 or None in r:
        return None, None
    pembilang = statistics.mean(r) * math.sqrt(252)
    dev = statistics.stdev(r)
    turun = math.sqrt(statistics.mean(min(0, x)**2 for x in r))
    return pembilang/dev if dev else None, pembilang/turun if turun else None


class ContohPRD(unittest.TestCase):
    def test_penutupan_bertahap(self):
        # volume bertanda, profit, commission, swap, fee
        rows = [('1',0,-2,0,0),('-.4',40,-1,0,0),('-.6',60,-2,-1,0)]
        sisa = buku = D('0')
        status = []
        for lot, *uang in rows:
            sisa += D(lot)
            buku += sum(uang)
            status.append((sisa, buku, sisa == 0))
        self.assertEqual(status, [(1,-2,False),(D('.6'),37,False),(0,94,True)])

    def test_arus_dana(self):
        akhir = 1000 + 500 + 94 - 100
        self.assertEqual((akhir, akhir - 20, akhir - 1000 - 500 + 100), (1494,1474,94))

    def test_pembalikan(self):
        porsi = D(7)*D('1.00')/D('1.40')
        self.assertEqual((porsi, D(7)-porsi),(5,2))

    def test_statistik(self):
        exp, wr, pf = ringkasan([100,-40,60,0,-20])
        self.assertEqual((exp, wr, round(pf,2)), (20,40,2.67))

    def test_tanpa_sampel(self):
        self.assertEqual(ringkasan([]),(None,None,None))
        self.assertIsNone(ringkasan([0,5])[2])
        self.assertEqual(rasio([0.1]*30),(None,None))
        self.assertEqual(rasio([0.1,-0.1]*14),(None,None))

    def test_rasio(self):
        self.assertEqual([round(x,2) for x in rasio([.02,-.01,0]*10)],[4.17,9.17])

    def test_imbal_hasil(self):
        self.assertEqual(D(1100)/1000 * D(1680)/1600 - 1,D('.155'))

    def test_drawdown(self):
        kurva = [100,120,90,110]
        dd = max(1 - x/max(kurva[:i+1]) for i,x in enumerate(kurva))
        self.assertEqual(dd, .25)

    def test_lot(self):
        biaya, risiko, step = D(240), D(50), D('.01')
        volume = (risiko/biaya/step).to_integral_value(rounding=ROUND_DOWN)*step
        self.assertEqual((volume,volume*biaya),(D('.20'),48))

    def test_wib(self):
        t = datetime.fromisoformat('2026-07-01T18:30:00+00:00')
        self.assertEqual(t.astimezone(ZoneInfo('Asia/Jakarta')).strftime('%d %H:%M'),'02 01:30')

    def test_anggaran(self):
        for rows, target in [([48,25,15,10,20],2265600),([240,250,60,80,100,150],16896000)]:
            self.assertEqual(sum(rows)*D('1.20')*16000,target)
        self.assertEqual(math.ceil(16896000/149000),114)


if __name__ == '__main__':
    unittest.main(verbosity=2)
