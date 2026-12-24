#!/usr/bin/env bash
# Tek kullanımlık kendinden imzalı sertifika (yalnız bu koşu): sertifika.sh <klasör>
set -euo pipefail
mkdir -p "$1"
openssl req -x509 -newkey rsa:2048 -nodes -days 3 -keyout "$1/key.pem" -out "$1/cert.pem" -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" -addext "basicConstraints=critical,CA:TRUE" 2>/dev/null
