-- Tautan asal gambar, misalnya snapshot TradingView. Kosong untuk gambar yang diunggah.
ALTER TABLE "trade_screenshots" ADD COLUMN "source_url" TEXT;
