#!/usr/bin/env bash
# Mengambil sertifikat akar (PEM) dari rantai sertifikat endpoint KEDIP untuk firmware ESP32.
# Jalankan di laptop/PC (butuh openssl). Hasil dicetak ke layar: salin ke ROOT_CA di config.h.
# Pemakaian: bash scripts/ambil-root-ca.sh [host]
set -euo pipefail
HOST="${1:-hpdbzayvfccuqmolpwxu.supabase.co}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
echo | openssl s_client -showcerts -servername "$HOST" -connect "$HOST:443" 2>/dev/null > "$TMP/out.txt"
awk -v d="$TMP" '/BEGIN CERTIFICATE/{n++; f=sprintf("%s/c%02d.pem", d, n); on=1} on{print > f} /END CERTIFICATE/{on=0; close(f)}' "$TMP/out.txt"
LAST="$(ls "$TMP"/c*.pem | tail -1)"
# Bila sertifikat teratas di rantai bukan akar (diterbitkan oleh pihak lain), cari akarnya di penyimpanan sistem.
ISSUER="$(openssl x509 -in "$LAST" -noout -issuer_hash)"; SUBJECT="$(openssl x509 -in "$LAST" -noout -subject_hash)"
if [ "$ISSUER" != "$SUBJECT" ]; then
  for dir in /etc/ssl/certs /etc/pki/tls/certs; do
    [ -e "$dir/$ISSUER.0" ] && { LAST="$dir/$ISSUER.0"; break; }
  done
fi
echo "# Subjek : $(openssl x509 -in "$LAST" -noout -subject)"
echo "# Berlaku: $(openssl x509 -in "$LAST" -noout -enddate)"
openssl x509 -in "$LAST"
