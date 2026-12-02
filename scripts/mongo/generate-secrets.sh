#!/usr/bin/env bash

set -euo pipefail

umask 077

SECRETS_DIR="/run/nexus-mongo"
CURRENT_DIR="$SECRETS_DIR/current"
DATA_DIR="/existing-data"

chmod 711 "$SECRETS_DIR"

# Preserva os segredos existentes
if [[ -e "$CURRENT_DIR" ]]; then
    if [[ -s "$CURRENT_DIR/root-password" && -s "$CURRENT_DIR/keyfile" ]]; then
        echo "MongoDB secrets already initialized."
        exit 0
    fi

    echo "ERROR: Incomplete MongoDB secrets."
    exit 1
fi

# Impede a geração de novos segredos para um banco existente
if [[ -n "$(find "$DATA_DIR" -mindepth 1 -maxdepth 1 -print -quit)" ]]; then
    echo "ERROR: Existing database without secrets."
    exit 1
fi

TEMP_DIR="$(mktemp -d "$SECRETS_DIR/.init.XXXXXX")"

trap 'rm -rf -- "$TEMP_DIR"' EXIT

# Senha administrativa de 256 bits
od -An -v -N 32 -tx1 /dev/urandom \
    | tr -d ' \n' > "$TEMP_DIR/root-password"

# Keyfile do Replica Set
head -c 756 /dev/urandom \
    | base64 > "$TEMP_DIR/keyfile"

chown -R mongodb:mongodb "$TEMP_DIR"

chmod 700 "$TEMP_DIR"
chmod 400 "$TEMP_DIR/root-password"
chmod 400 "$TEMP_DIR/keyfile"

mv -T "$TEMP_DIR" "$CURRENT_DIR"

echo "MongoDB secrets successfully initialized."