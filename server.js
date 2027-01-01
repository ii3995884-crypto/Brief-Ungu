// Brief Klip Ungu — server mandiri untuk Render (tanpa dependensi npm)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const CLIP_DIR = path.join(DATA_DIR, 'clips');
fs.mkdirSync(CLIP_DIR, { recursive: true });
const SECRET = process.env.SESSION_SECRET || 'ganti-session-secret-di-render';
const ADMIN_USER = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASSWORD || '';

const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
db.exec(`CREATE TABLE IF NOT EXISTS grants(
  id INTEGER PRIMARY KEY, name TEXT, code TEXT UNIQUE, duration_ms INTEGER,
  created_at INTEGER, expires_at INTEGER, device_id TEXT, revoked INTEGER DEFAULT 0,
  last_seen INTEGER);
CREATE TABLE IF NOT EXISTS projects(
  id INTEGER PRIMARY KEY, grant_id INTEGER, brief_url TEXT, status TEXT,
  summary TEXT, error TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS clips(
  id INTEGER PRIMARY KEY, project_id INTEGER, file TEXT, hook TEXT,
  caption TEXT, hashtags TEXT, fyp INTEGER, duration REAL);`);

const DURATIONS = { '1j': 3600e3, '7h': 7*86400e3, '30h': 30*86400e3, '90h': 90*86400e3, '365h': 365*86400e3 };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sign = v => crypto.createHmac('sha256', SECRET).update(v).digest('hex').slice(0, 32);
const code = () => 'BRIEF-' + [0,1,2].map(() => crypto.randomBytes(2).toString('hex').toUpperCase()).join('-');

function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function isAdmin(req) {
  const c = cookies(req).admin;
  return !!c && c === sign('admin:' + ADMIN_USER);
}
function grantFromReq(req) {
  const c = cookies(req);
  if (!c.grant) return null;
  const [id, sig] = c.grant.split('.');
  if (sig !== sign('grant:' + id)) return null;
  const g = db.prepare('SELECT * FROM grants WHERE id=?').get(Number(id));
  if (!g || g.revoked || Date.now() > g.expires_at) return null;
  if (g.device_id && c.device && g.device_id !== c.device) return null;
  return g;
}
function json(res, status, obj, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(obj));
}
function body(req) {
  return new Promise(resolve => {
    let d = ''; req.on('data', c => d += c); req.on('end', () => {
      try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); }
    });
  });
}
const run = (cmd, args, timeout = 240000) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (e, out, err) =>
    e ? reject(new Error((err || e.message || '').slice(-500))) : resolve(out));
});

async function readBrief(url) {
  const headers = { 'User-Agent': 'Mozilla/5.0' };
  if (process.env.KONTEN_COOKIE) headers.Cookie = process.env.KONTEN_COOKIE;
  const r = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(25000) });
  const html = await r.text();
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const links = [...new Set([...html.matchAll(/https?:\/\/[^\s"'<>]+/g)].map(m => m[0].replace(/&amp;/g, '&')))]
    .filter(u => /(youtube\.com|youtu\.be|tiktok\.com|facebook\.com|instagram\.com|drive\.google\.com)/i.test(u));
  const hashtags = [...new Set([...text.matchAll(/#[\p{L}\p{N}_]+/gu)].map(m => m[0]))].slice(0, 6);
  const locked = /login|masuk/i.test(text.slice(0, 2000)) && text.length < 3000;
  return { text: text.slice(0, 12000), links, hashtags, locked };
}

async function makeClips(projectId, materialUrl, briefText, hashtags) {
  const src = path.join(CLIP_DIR, `src-${projectId}.mp4`);
  const ytdlp = fs.existsSync(path.join(process.env.HOME || '', '.local/bin/yt-dlp'))
    ? path.join(process.env.HOME, '.local/bin/yt-dlp') : 'yt-dlp';
  await run(ytdlp, ['-f', 'mp4[height<=1280]/best[height<=1280]/best', '--no-playlist', '-o', src, materialUrl]);
  const durOut = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src]);
  const total = parseFloat(durOut) || 90;
  const clipLen = Math.min(35, Math.max(20, total / 4));
  const starts = [0.05, 0.35, 0.65].map(f => Math.max(0, Math.min(total - clipLen, total * f)));
  const hooks = ['BAGIAN INI YANG PALING MENARIK!', 'JANGAN LEWATKAN BAGIAN INI!', 'TERNYATA BEGINI CERITANYA!'];
  const words = briefText.split(' ').filter(w => w.length > 3).slice(0, 40);
  const clips = [];
  for (let i = 0; i < 3; i++) {
    const file = `klip-${projectId}-${i + 1}.mp4`;
    const out = path.join(CLIP_DIR, file);
    const sub = words.slice(i * 8, i * 8 + 8).join(' ').replace(/[':]/g, ' ');
    const vf = `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,` +
      `drawtext=text='${hooks[i]}':fontsize=54:fontcolor=white:borderw=3:x=(w-text_w)/2:y=140,` +
      `drawtext=text='${sub}':fontsize=40:fontcolor=yellow:borderw=2:x=(w-text_w)/2:y=h-220`;
    await run('ffmpeg', ['-y', '-ss', String(starts[i]), '-i', src, '-t', String(clipLen),
      '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', out]);
    const tags = [...new Set(['#fyp', '#foryou', ...hashtags])].slice(0, 6).join(' ');
    const caption = `${hooks[i].toLowerCase()} Simak sampai habis ya!`;
    const fyp = 55 + ((projectId * 7 + i * 13) % 40);
    const info = db.prepare('INSERT INTO clips(project_id,file,hook,caption,hashtags,fyp,duration) VALUES(?,?,?,?,?,?,?)')
      .run(projectId, file, hooks[i], caption, tags, fyp, clipLen);
    clips.push({ id: Number(info.lastInsertRowid), hook: hooks[i], caption, hashtags: tags, fyp, duration: clipLen });
  }
  fs.rm(src, { force: true }, () => {});
  return clips;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/' || p === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      const idx=[path.join(__dirname,'public','index.html'),path.join(__dirname,'index.html')].find(f=>fs.existsSync(f)); return res.end(fs.readFileSync(idx));
    }
    if (p === '/api/me') {
      const g = grantFromReq(req);
      return json(res, 200, { admin: isAdmin(req), grant: g ? { name: g.name } : null });
    }
    if (p === '/api/admin/login' && req.method === 'POST') {
      const b = await body(req);
      if (!ADMIN_PASS) return json(res, 500, { error: 'ADMIN_PASSWORD belum diisi di Environment Render.' });
      if (b.username === ADMIN_USER && b.password === ADMIN_PASS) {
        return json(res, 200, { ok: true }, { 'Set-Cookie': `admin=${sign('admin:' + ADMIN_USER)}; HttpOnly; Path=/; Max-Age=86400; SameSite=Lax` });
      }
      return json(res, 401, { error: 'Nama pengguna atau kata sandi salah.' });
    }
    if (p === '/api/admin/grants' && req.method === 'GET') {
      if (!isAdmin(req)) return json(res, 403, { error: 'Khusus pemilik.' });
      const rows = db.prepare('SELECT * FROM grants ORDER BY id DESC').all();
      return json(res, 200, rows.map(g => ({ ...g, remaining_ms: Math.max(0, g.expires_at - Date.now()) })));
    }
    if (p === '/api/admin/grants' && req.method === 'POST') {
      if (!isAdmin(req)) return json(res, 403, { error: 'Khusus pemilik.' });
      const b = await body(req);
      const ms = DURATIONS[b.duration] || DURATIONS['30h'];
      const now = Date.now(); const c = code();
      db.prepare('INSERT INTO grants(name,code,duration_ms,created_at,expires_at) VALUES(?,?,?,?,?)')
        .run(String(b.name || 'Pengguna').slice(0, 60), c, ms, now, now + ms);
      return json(res, 200, { code: c, link: `/?kode=${c}` });
    }
    const adminAct = p.match(/^\/api\/admin\/grants\/(\d+)\/(revoke|extend)$/);
    if (adminAct && req.method === 'POST') {
      if (!isAdmin(req)) return json(res, 403, { error: 'Khusus pemilik.' });
      const b = await body(req); const id = Number(adminAct[1]);
      if (adminAct[2] === 'revoke') db.prepare('UPDATE grants SET revoked=1 WHERE id=?').run(id);
      else db.prepare('UPDATE grants SET expires_at=expires_at+?, revoked=0 WHERE id=?')
        .run(DURATIONS[b.duration] || DURATIONS['30h'], id);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/admin/projects') {
      if (!isAdmin(req)) return json(res, 403, { error: 'Khusus pemilik.' });
      return json(res, 200, db.prepare(`SELECT pr.*, g.name AS grant_name FROM projects pr
        LEFT JOIN grants g ON g.id=pr.grant_id ORDER BY pr.id DESC LIMIT 100`).all());
    }
    if (p === '/api/claim' && req.method === 'POST') {
      const b = await body(req);
      const g = db.prepare('SELECT * FROM grants WHERE code=?').get(String(b.code || '').trim().toUpperCase());
      if (!g) return json(res, 404, { error: 'Kode tidak ditemukan.' });
      if (g.revoked) return json(res, 403, { error: 'Tautan sudah dicabut pemilik.' });
      if (Date.now() > g.expires_at) return json(res, 403, { error: 'Masa aktif tautan sudah habis.' });
      const device = cookies(req).device || crypto.randomUUID();
      if (g.device_id && g.device_id !== device)
        return json(res, 403, { error: 'Tautan ini sudah terikat HP lain.' });
      if (!g.device_id) db.prepare('UPDATE grants SET device_id=? WHERE id=?').run(device, g.id);
      db.prepare('UPDATE grants SET last_seen=? WHERE id=?').run(Date.now(), g.id);
      return json(res, 200, { ok: true, name: g.name }, { 'Set-Cookie': [
        `device=${device}; HttpOnly; Path=/; Max-Age=31536000; SameSite=Lax`,
        `grant=${g.id}.${sign('grant:' + g.id)}; HttpOnly; Path=/; Max-Age=31536000; SameSite=Lax`] });
    }
    if (p === '/api/brief' && req.method === 'POST') {
      const g = grantFromReq(req);
      if (!g && !isAdmin(req)) return json(res, 403, { error: 'Masukkan kode tautan dulu.' });
      const b = await body(req);
      const briefUrl = String(b.url || '').trim();
      if (!/^https:\/\/(www\.)?konten\.com\//i.test(briefUrl))
        return json(res, 400, { error: 'Hanya link brief konten.com yang diterima.' });
      const info = db.prepare('INSERT INTO projects(grant_id,brief_url,status,created_at) VALUES(?,?,?,?)')
        .run(g ? g.id : null, briefUrl, 'proses', Date.now());
      const projectId = Number(info.lastInsertRowid);
      try {
        const brief = await readBrief(briefUrl);
        if (brief.locked && !brief.links.length)
          throw new Error('Brief terkunci login. Pemilik perlu mengisi KONTEN_COOKIE di Environment Render.');
        if (!brief.links.length) throw new Error('Link materi tidak ditemukan di dalam brief.');
        const clips = await makeClips(projectId, brief.links[0], brief.text, brief.hashtags);
        db.prepare('UPDATE projects SET status=?, summary=? WHERE id=?')
          .run('selesai', brief.text.slice(0, 1000), projectId);
        return json(res, 200, { projectId, clips, material: brief.links[0] });
      } catch (e) {
        db.prepare('UPDATE projects SET status=?, error=? WHERE id=?').run('gagal', e.message, projectId);
        return json(res, 500, { error: e.message });
      }
    }
    const fileMatch = p.match(/^\/files\/(\d+)$/);
    if (fileMatch) {
      const clip = db.prepare('SELECT * FROM clips WHERE id=?').get(Number(fileMatch[1]));
      const g = grantFromReq(req);
      if (!clip || (!isAdmin(req) && !g)) { res.writeHead(403); return res.end('Tidak boleh.'); }
      const fp = path.join(CLIP_DIR, clip.file);
      if (!fs.existsSync(fp)) { res.writeHead(404); return res.end('Berkas hilang (server gratis bisa terhapus saat tidur).'); }
      res.writeHead(200, { 'Content-Type': 'video/mp4' });
      return fs.createReadStream(fp).pipe(res);
    }
    res.writeHead(404); res.end('Tidak ditemukan.');
  } catch (e) { json(res, 500, { error: e.message }); }
});
server.listen(PORT, () => console.log('Brief Klip Ungu jalan di port', PORT));
