#!/usr/bin/env bash
# Chromium'a özgü başlatma bayraklarını ayıklar (testler launchOptions.args ile veriyor), WebKit'i açar.
# Alan adı eşlemesini tls-vekil.mjs'in CONNECT vekili yapar; HTTPS olduğu için "güvenli köken" bayrağı gerekmez.
a=()
for x in "$@"; do case "$x" in --host-resolver-rules=*|--unsafely-treat-insecure-origin-as-secure=*) ;; *) a+=("$x") ;; esac; done
exec "$WEBKIT_IKILI" "${a[@]}"
