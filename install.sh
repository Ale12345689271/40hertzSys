#!/usr/bin/env bash
# Instalador de 40hertz para Termux
set -e
echo "[40hertz] Instalando dependencias del sistema..."
pkg update -y
pkg install -y nodejs-lts ffmpeg git
echo "[40hertz] Instalando módulos de Node..."
npm install
echo ""
echo "[40hertz] Listo. Inicia el bot con:  npm start"
