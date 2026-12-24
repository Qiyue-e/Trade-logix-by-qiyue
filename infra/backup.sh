#!/usr/bin/env bash
# Cadangan harian untuk pilot: basis data, berkas privat, dan daftar akun yang sudah dihapus.
# Pemakaian: infra/backup.sh /folder/tujuan   (folder tujuan harus berada di disk terenkripsi)
set -euo pipefail
dest="${1:?sebutkan folder tujuan}"
cd "$(dirname "$0")/.."
umask 077
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$dest"
dc() { docker compose --env-file infra/.env.production -f infra/compose.yaml "$@"; }
dc exec -T db pg_dump -U postgres -Fc tradelogix > "$dest/db-$stamp.dump.part"
dc exec -T db pg_restore --list < "$dest/db-$stamp.dump.part" > /dev/null
dc exec -T api tar -C /data -czf - storage > "$dest/files-$stamp.tgz.part"
dc exec -T db psql -U postgres -d tradelogix -At -c "select id from users where status = 'deleted'" > "$dest/deleted-users-$stamp.txt"
mv "$dest/db-$stamp.dump.part" "$dest/db-$stamp.dump"
mv "$dest/files-$stamp.tgz.part" "$dest/files-$stamp.tgz"
echo "Cadangan selesai: $dest ($stamp)"
