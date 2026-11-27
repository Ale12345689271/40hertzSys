cd ~/40hertz
cp index.js index.js.bak
cat > index.js << 'EOF'
const pino = require('pino');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { installSoundStickerSupport, sendSoundSticker } = require('./soundSticker');
const run = promisify(execFile);

let makeWASocket, useMultiFileAuthState, DisconnectReason, downloadMediaMessage,
  fetchLatestBaileysVersion, normalizeMessageContent, Browsers, proto;

async function loadBaileys() {
  const ns = await import('@whiskeysockets/baileys');
  const B = ns.useMultiFileAuthState ? ns : ns.default;
  makeWASocket = B.makeWASocket || ns.default;
  if (typeof makeWASocket !== 'function') makeWASocket = makeWASocket.default;
  ({ useMultiFileAuthState, DisconnectReason, downloadMediaMessage,
    fetchLatestBaileysVersion, normalizeMessageContent, Browsers, proto } = B);
}

const BOT_NAME = '40hertz';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), '40hz-'));
const logger = pino({ level: 'silent' });

function buildMenu() {
  let version = '1.0.0';
  try { version = require('./package.json').version; } catch {}
  let hora = '--:--';
  try {
    hora = new Date().toLocaleTimeString('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires',
      hour: '2-digit', minute: '2-digit', hour12: false,
    });
  } catch {}
  return `╭ ━━〔 40hertz 〕━━━╮
⚙  BOT STICKER SYSTEM
╰ ━━━━━━━━━━━ ╯

「 gram filho da puta, te amo 」

━━━━━━━━
〔 COMMANDS 〕
━━━━━━━━

▸ /menu
└ mostrar todos los comandos

▸ /s
└ convertir imágenes y videos

▸ /sa
└ crear stickers con audio

▸ /saa
└ enviar sticker y audio
en mensajes separados

▸ /toimg
└ convertir un sticker en
imagen o video (responde
al sticker)

▸ /musica
└ descargar música por
nombre o enlace

▸ /bloquear  /desbloquear
└ (solo dueño) bloquear un
número o @mención: 30m,
2h, 1d o permanente.
Ver: /bloqueados

━━━━━━━━━
〔 INFORMATION 〕
━━━━━━━━━

▸ sistema: Ubuntu
▸ versión: ${version}
▸ estado: *funcionando*
▸ horario: ${hora}

━━━━━━━━━━━━
        40HERTZ © 2026
── STICKER ENGINE ──
╰━━━━━━━━━━╯`;
}

const ask = (q) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(q, (a) => { rl.close(); resolve(a); });
  });

const rm = (...files) => files.forEach((f) => fs.rmSync(f, { force: true }));

const VIDEO_LEVELS = [
  { q: 45, fps: 15 }, { q: 35, fps: 12 }, { q: 25, fps: 10 }, { q: 15, fps: 8 },
];
const MAX_STICKER = 480 * 1024;
const SOUND_MAX = 7;

async function toSticker(buf, isVideo, maxSec = 8) {
  const id = crypto.randomUUID();
  const inp = path.join(TMP, id + (isVideo ? '.mp4' : '.img'));
  const out = pa
