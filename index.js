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

const BOT_NAME = '40hertzSys';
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
  const out = path.join(TMP, id + '.webp');
  fs.writeFileSync(inp, buf);
  const levels = isVideo ? VIDEO_LEVELS : [{ q: 75, fps: 0 }];
  try {
    let res;
    for (const { q, fps } of levels) {
      const vf = 'scale=512:512,setsar=1,format=rgba' + (fps ? ',fps=' + fps : '');
      const args = ['-y', '-loglevel', 'error', '-i', inp];
      if (isVideo) args.push('-t', String(maxSec));
      args.push('-vf', vf, '-vcodec', 'libwebp', '-lossless', '0',
        '-q:v', String(q), '-loop', '0', '-an', '-pix_fmt', 'yuva420p', out);
      await run('ffmpeg', args);
      res = fs.readFileSync(out);
      if (res.length <= MAX_STICKER) break;
    }
    return res;
  } finally {
    rm(inp, out);
  }
}

async function toVoiceNote(buf) {
  const id = crypto.randomUUID();
  const inp = path.join(TMP, id + '.in');
  const out = path.join(TMP, id + '.ogg');
  fs.writeFileSync(inp, buf);
  try {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', inp, '-vn', '-t', '60',
      '-c:a', 'libopus', '-b:a', '64k', out]);
    return fs.readFileSync(out);
  } finally {
    rm(inp, out);
  }
}

async function prepSoundAudio(buf, maxSec) {
  const id = crypto.randomUUID();
  const inp = path.join(TMP, id + '.in');
  const out = path.join(TMP, id + '.ogg');
  fs.writeFileSync(inp, buf);
  try {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', inp, '-vn', '-t', String(maxSec),
      '-c:a', 'libopus', '-b:a', '32k', '-ac', '1', '-ar', '48000',
      '-application', 'audio', '-map_metadata', '-1', out]);
    const audio = fs.readFileSync(out);
    if (audio.length <= 1024) return null;

    const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', out,
      '-f', 's16le', '-ac', '1', '-ar', '8000', 'pipe:1'],
      { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
    const n = Math.floor(stdout.length / 2);
    if (n < 800) return null;

    const buckets = 64;
    const size = Math.max(1, Math.floor(n / buckets));
    const lv = [];
    for (let b = 0; b < buckets; b++) {
      let sum = 0, c = 0;
      for (let i = b * size; i < Math.min((b + 1) * size, n); i++) {
        const v = stdout.readInt16LE(i * 2);
        sum += v * v; c++;
      }
      lv.push(c ? Math.sqrt(sum / c) : 0);
    }
    const max = Math.max(...lv) || 1;
    const waveform = new Uint8Array(lv.map((v) => Math.round((v / max) * 100)));
    return { audio, seconds: Math.max(1, Math.round(n / 8000)), waveform };
  } catch (e) {
    return null;
  } finally {
    rm(inp, out);
  }
}

const getText = (c) =>
  c.conversation || c.extendedTextMessage?.text ||
  c.imageMessage?.caption || c.videoMessage?.caption || '';

const getCtx = (c) =>
  c.extendedTextMessage?.contextInfo || c.imageMessage?.contextInfo ||
  c.videoMessage?.contextInfo || null;

const download = (sock, msg) =>
  downloadMediaMessage(msg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });

const quotedAsMessage = (msg, ctx) => ({
  key: { remoteJid: msg.key.remoteJid, id: ctx.stanzaId, participant: ctx.participant },
  message: ctx.quotedMessage,
});

const BLOCK_FILE = path.join(__dirname, 'blocked.json');
let blocked = [];
try { blocked = JSON.parse(fs.readFileSync(BLOCK_FILE, 'utf8')); } catch {}
const saveBlocked = () => {
  try { fs.writeFileSync(BLOCK_FILE, JSON.stringify(blocked, null, 2)); }
  catch (e) { console.error('No se pudo guardar blocked.json:', e.message); }
};
const digitsOf = (jid) => String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');

function senderIds(key) {
  const group = String(key.remoteJid || '').endsWith('@g.us');
  const raw = group ? [key.participant, key.participantAlt] : [key.remoteJid, key.remoteJidAlt];
  return [...new Set(raw.filter(Boolean).map(digitsOf).filter(Boolean))];
}
const OWNER_FILE = path.join(__dirname, 'owner.txt');
const OWNER_IDS_FILE = path.join(__dirname, 'owner_ids.json');
const ownerNumbers = new Set(
  [process.env.OWNER_NUMBER || '', (() => { try { return fs.readFileSync(OWNER_FILE, 'utf8'); } catch { return ''; } })()]
    .join(',').split(/[\s,;]+/).map((n) => n.replace(/\D/g, '')).filter((n) => n.length >= 7)
);
let ownerAliases = [];
try { ownerAliases = JSON.parse(fs.readFileSync(OWNER_IDS_FILE, 'utf8')); } catch {}

function senderJids(key) {
  const group = String(key.remoteJid || '').endsWith('@g.us');
  return (group ? [key.participant, key.participantAlt] : [key.remoteJid, key.remoteJidAlt]).filter(Boolean);
}

async function isOwner(sock, msg) {
  if (msg.key.fromMe) return !ownerNumbers.size;
  if (!ownerNumbers.size) return false;
  const jids = senderJids(msg.key);
  const ids = [...new Set(jids.map(digitsOf).filter(Boolean))];
  let match = ids.some((i) => ownerNumbers.has(i));
  if (!match) {
    if (ids.some((i) => ownerAliases.includes(i))) return true;
    for (const j of jids.filter((x) => x.endsWith('@lid'))) {
      try {
        const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(j);
        if (pn && ownerNumbers.has(digitsOf(pn))) { match = true; break; }
      } catch {}
    }
  }
  if (match) {
    const nuevos = ids.filter((i) => !ownerNumbers.has(i) && !ownerAliases.includes(i));
    if (nuevos.length) {
      ownerAliases.push(...nuevos);
      try { fs.writeFileSync(OWNER_IDS_FILE, JSON.stringify(ownerAliases)); } catch {}
    }
  }
  return match;
}

function purgeExpired() {
  const now = Date.now();
  const before = blocked.length;
  blocked = blocked.filter((b) => !b.until || b.until > now);
  if (blocked.length !== before) saveBlocked();
}
function isBlocked(key) {
  purgeExpired();
  const ids = senderIds(key);
  return blocked.some((b) => b.ids.some((i) => ids.includes(i)));
}
function parseDuration(t) {
  const m = /^(\d+)(m|min|h|d)$/i.exec(t || '');
  if (!m) return null;
  const n = Number(m[1]);
  const u = m[2].toLowerCase();
  return n * (u === 'd' ? 86400000 : u === 'h' ? 3600000 : 60000);
}
function fmtMs(ms) {
  const m = Math.max(1, Math.ceil(ms / 60000));
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return h + ' h' + (r ? ' ' + r + ' min' : '');
  const d = Math.floor(h / 24), hr = h % 24;
  return d + ' d' + (hr ? ' ' + hr + ' h' : '');
}

const MUSIC_MAX_SEC = 600;
const MUSIC_MAX_BYTES = 15 * 1024 * 1024;
let musicBusy = false;
const MUSIC_DELETE_STATUS = true;

async function downloadMusic(query) {
  if (musicBusy) { const e = new Error('BUSY'); e.code = 'BUSY'; throw e; }
  musicBusy = true;
  const id = crypto.randomUUID();
  const base = path.join(TMP, id);
  const target = /^https?:\/\//i.test(query) ? query : 'ytsearch1:' + query;
  const common = ['--no-playlist', '--no-warnings', '--js-runtimes', 'node',
    '-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '--audio-quality', '5',
    '--match-filter', 'duration<=' + MUSIC_MAX_SEC,
    '--no-simulate', '--print', '%(title)s', '-o', base + '.%(ext)s'];

  const attempts = [
    [],
    ['--remote-components', 'ejs:github'],
    ['--remote-components', 'ejs:github', '--extractor-args', 'youtube:player_client=android_vr'],
  ];
  let lastErr;
  try {
    for (const extra of attempts) {
      try {
        const { stdout } = await run('yt-dlp', [...common, ...extra, target],
          { timeout: 150000, maxBuffer: 8 * 1024 * 1024 });
        const file = base + '.mp3';
        if (!fs.existsSync(file)) { const e = new Error('NOFILE'); e.code = 'NOFILE'; throw e; }
        const data = fs.readFileSync(file);
        if (data.length > MUSIC_MAX_BYTES) { const e = new Error('BIG'); e.code = 'BIG'; throw e; }
        const title = (stdout.trim().split('\n')[0] || 'musica').replace(/[\\/:*?"<>|]/g, '').slice(0, 80);
        return { title, data };
      } catch (e) {
        if (['ENOENT', 'NOFILE', 'BIG'].includes(e.code)) throw e;
        if (e.killed) { e.code = 'TIMEOUT'; throw e; }
        lastErr = e;
        const detail = String(e.stderr || e.message).trim().split('\n').filter(Boolean).pop();
        console.error(`[${BOT_NAME}] yt-dlp falló:`, detail);
      }
    }
    if (/403/.test(String(lastErr?.stderr || lastErr?.message))) lastErr.code = 'E403';
    throw lastErr;
  } finally {
    musicBusy = false;
    for (const f of fs.readdirSync(TMP)) if (f.startsWith(id)) rm(path.join(TMP, f));
  }
}

const META_COMBINED = false;

function withExif(webp, who) {
  try {
    if (webp.toString('ascii', 0, 4) !== 'RIFF' || webp.toString('ascii', 8, 12) !== 'WEBP') return webp;
    const json = {
      'sticker-pack-id': crypto.randomUUID(),
      'sticker-pack-name': META_COMBINED ? `${BOT_NAME} | ${who}` : BOT_NAME,
      'sticker-pack-publisher': META_COMBINED ? ' ' : who,
      emojis: [''],
    };
    const jb = Buffer.from(JSON.stringify(json), 'utf8');
    const head = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
      0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
    const exif = Buffer.concat([head, jb]);
    exif.writeUIntLE(jb.length, 14, 4);
    const chunk = Buffer.alloc(8);
    chunk.write('EXIF', 0, 'ascii');
    chunk.writeUInt32LE(exif.length, 4);
    const pad = Buffer.alloc(exif.length % 2);

    let body = Buffer.from(webp.subarray(12));
    if (body.toString('ascii', 0, 4) === 'VP8X') {
      body[8] |= 0x08;
    } else {
      const vp8x = Buffer.alloc(18);
      vp8x.write('VP8X', 0, 'ascii');
      vp8x.writeUInt32LE(10, 4);
      vp8x[8] = 0x08;
      vp8x.writeUIntLE(511, 12, 3);
      vp8x.writeUIntLE(511, 15, 3);
      body = Buffer.concat([vp8x, body]);
    }
    const payload = Buffer.concat([Buffer.from('WEBP', 'ascii'), body, chunk, exif, pad]);
    const riff = Buffer.alloc(8);
    riff.write('RIFF', 0, 'ascii');
    riff.writeUInt32LE(payload.length, 4);
    return Buffer.concat([riff, payload]);
  } catch (e) {
    console.error('No se pudo agregar el texto al sticker:', e.message);
    return webp;
  }
}

function isAnimatedWebp(b) {
  return b.length > 21 && b.toString('ascii', 8, 12) === 'WEBP' &&
    b.toString('ascii', 12, 16) === 'VP8X' && (b[20] & 0x02) !== 0;
}

async function stickerToMedia(buf) {
  const animated = isAnimatedWebp(buf);
  const id = crypto.randomUUID();
  const inp = path.join(TMP, id + '.webp');
  const out = path.join(TMP, id + (animated ? '.mp4' : '.png'));
  fs.writeFileSync(inp, buf);

  const fc = '[1:v]format=rgba[fg];[0:v][fg]overlay=shortest=1,format=' + (animated ? 'yuv420p' : 'rgb24');
  const args = ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=512x512',
    '-i', inp, '-filter_complex', fc];
  if (animated) args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-an', '-movflags', '+faststart');
  else args.push('-frames:v', '1');
  args.push(out);
  const noAnim = () => { const x = new Error('NO_ANIM'); x.code = 'NO_ANIM'; return x; };
  try {
    try { await run('ffmpeg', args); } catch (e) { throw animated ? noAnim() : e; }
    if (animated) {
      let n = 0;
      try {
        const { stdout } = await run('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0',
          '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', out]);
        n = parseInt(stdout, 10) || 0;
      } catch {}
      if (n < 2) throw noAnim();
    }
    return { type: animated ? 'video' : 'image', data: fs.readFileSync(out) };
  } finally {
    rm(inp, out);
  }
}

async function handleMessage(sock, msg) {
  if (!msg.message) return;
  const jid = msg.key.remoteJid;
  if (!msg.key.fromMe && !(await isOwner(sock, msg)) && isBlocked(msg.key)) return;
  const content = normalizeMessageContent(msg.message);
  if (!content) return;
  const cmd = getText(content).trim().toLowerCase().split(/\s+/)[0];

  if (cmd === '/menu' || cmd === '/help') {
    return sock.sendMessage(jid, { text: buildMenu() }, { quoted: msg });
  }

  if (cmd === '/bloquear' || cmd === '/desbloquear' || cmd === '/bloqueados') {
    if (!(await isOwner(sock, msg))) {
      console.log(`[${BOT_NAME}] Comando de dueño rechazado. ID del remitente: ${senderIds(msg.key).join(', ')}`);
      return;
    }
    purgeExpired();
    if (cmd === '/bloqueados') {
      if (!blocked.length) return sock.sendMessage(jid, { text: 'No hay números bloqueados.' }, { quoted: msg });
      const lines = blocked.map((b, i) =>
        `${i + 1}. +${b.ids[0]} — ${b.until ? 'quedan ' + fmtMs(b.until - Date.now()) : 'permanente'}`);
      return sock.sendMessage(jid, { text: '🚫 Bloqueados:\n' + lines.join('\n') }, { quoted: msg });
    }
    const args = getText(content).trim().split(/\s+/).slice(1);
    const c1 = getCtx(content);
    if (cmd === '/desbloquear' && (args[0] || '').toLowerCase() === 'todos') {
      blocked = []; saveBlocked();
      return sock.sendMessage(jid, { text: '✅ Se desbloquearon todos los números.' }, { quoted: msg });
    }
    const numArgs = args.filter((a) => /^\+?\d{7,}$/.test(a.replace(/-/g, '')));
    const durArg = args.find((a) => parseDuration(a));
    const isGroupChat = jid.endsWith('@g.us');

    const targets = [];
    const addTarget = (j) => {
      const d = digitsOf(j);
      if (d && !targets.some((t) => t.ids.includes(d))) targets.push({ ids: [d], jid: j });
    };
    for (const mj of c1?.mentionedJid || []) addTarget(mj);
    for (const n of numArgs) addTarget(digitsOf(n.replace(/-/g, '')) + '@s.whatsapp.net');
    if (!targets.length && c1?.participant) addTarget(c1.participant);
    if (!targets.length && !isGroupChat) {
      const ids = [...new Set([digitsOf(msg.key.remoteJid), digitsOf(msg.key.remoteJidAlt)].filter(Boolean))];
      if (ids.length) targets.push({ ids, jid: msg.key.remoteJid });
    }
    if (!targets.length) {
      return sock.sendMessage(jid, {
        text: 'Uso:\n/bloquear @mención [30m | 2h | 1d]\n/bloquear 5491112345678 [tiempo]\n/desbloquear @mención\n/desbloquear todos\n/bloqueados\n\nTambién puedes responder al mensaje de alguien con /bloquear.',
      }, { quoted: msg });
    }
    const me = [digitsOf(sock.user?.id), digitsOf(sock.user?.lid)].filter(Boolean);
    const valid = targets.filter((t) => !t.ids.some((i) => me.includes(i) || ownerNumbers.has(i) || ownerAliases.includes(i)));
    if (!valid.length) {
      return sock.sendMessage(jid, { text: 'No puedes bloquearte a ti mismo.' }, { quoted: msg });
    }
    const ms = durArg ? parseDuration(durArg) : null;
    for (const t of valid) {
      blocked = blocked.filter((b) => !b.ids.some((i) => t.ids.includes(i)));
      if (cmd === '/bloquear') blocked.push({ ids: t.ids, until: ms ? Date.now() + ms : null, at: Date.now() });
    }
    saveBlocked();
    const names = valid.map((t) => '@' + t.ids[0]).join(', ');
    const plural = valid.length > 1 ? 's' : '';
    const text = cmd === '/bloquear'
      ? `🚫 ${names} bloqueado${plural} ${ms ? 'por ' + fmtMs(ms) : 'de forma permanente'}.`
      : `✅ ${names} desbloqueado${plural}.`;
    return sock.sendMessage(jid, { text, mentions: valid.map((t) => t.jid) }, { quoted: msg });
  }

  if (cmd === '/musica' || cmd === '/play' || cmd === '/mp3') {
    const query = getText(content).trim().split(/\s+/).slice(1).join(' ');
    if (!query) {
      return sock.sendMessage(jid, { text: 'Uso: /musica nombre de la canción o enlace' }, { quoted: msg });
    }
    const status = await sock.sendMessage(jid, { text: '🎵 Buscando y descargando...' }, { quoted: msg });
    try {
      const r = await downloadMusic(query);
      await sock.sendMessage(jid, { audio: r.data, mimetype: 'audio/mpeg', fileName: r.title + '.mp3' }, { quoted: msg });
      if (MUSIC_DELETE_STATUS) await sock.sendMessage(jid, { delete: status.key }).catch(() => {});
    } catch (e) {
      console.error(`[${BOT_NAME}] Música:`, e.message);
      const txt =
        e.code === 'BUSY' ? 'Estoy descargando otra canción, intenta en un momento.' :
        e.code === 'ENOENT' ? 'Falta instalar yt-dlp en el servidor (pkg install yt-dlp).' :
        e.code === 'NOFILE' ? `No pude descargarla. Puede durar más de ${MUSIC_MAX_SEC / 60} minutos o no estar disponible.` :
        e.code === 'BIG' ? 'El archivo es demasiado pesado para enviarlo por WhatsApp.' :
        e.code === 'TIMEOUT' ? 'La descarga tardó demasiado, intenta de nuevo.' :
        e.code === 'E403' ? 'YouTube bloqueó la descarga (error 403). Hay que actualizar yt-dlp en el servidor.' :
        'No pude descargar la música 😕';

      await sock.sendMessage(jid, { text: txt, edit: status.key }).catch(() =>
        sock.sendMessage(jid, { text: txt }, { quoted: msg }));
    }
    return;
  }

  if (cmd === '/toimg' || cmd === '/convertir' || cmd === '/tomp4') {
    const c0 = getCtx(content);
    const q0 = c0?.quotedMessage ? normalizeMessageContent(c0.quotedMessage) : null;
    if (!q0?.stickerMessage) {
      return sock.sendMessage(jid, { text: 'Responde a un sticker con /toimg' }, { quoted: msg });
    }
    try {
      const buf = await download(sock, quotedAsMessage(msg, c0));
      const r = await stickerToMedia(buf);
      if (r.type === 'video') await sock.sendMessage(jid, { video: r.data, mimetype: 'video/mp4' }, { quoted: msg });
      else await sock.sendMessage(jid, { image: r.data }, { quoted: msg });
    } catch (e) {
      console.error(`[${BOT_NAME}] Error al convertir:`, e.message);
      await sock.sendMessag
