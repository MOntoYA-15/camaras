require('dotenv').config();
const express    = require('express');
const jwt        = require('jsonwebtoken');
const { spawn }  = require('child_process');
const http       = require('http');
const path       = require('path');
const fs         = require('fs');

const app    = express();
const server = http.createServer(app);

// ─── CONFIG ────────────────────────────────────────────────────────────────
const PORT        = process.env.PORT        || 3000;
const JWT_SECRET  = process.env.JWT_SECRET  || 'dvr_viewer_secret_2024';
const ADMIN_USER  = process.env.ADMIN_USER  || 'admin';
const ADMIN_PASS  = process.env.ADMIN_PASS  || 'b@ch1_2';
const STREAMS_DIR = process.env.STREAMS_DIR || path.join(__dirname, 'streams');
const CONFIG_FILE = path.join(__dirname, 'config', 'dvrs.json');

// ─── SETUP DIRECTORIES ─────────────────────────────────────────────────────
[STREAMS_DIR, path.dirname(CONFIG_FILE)].forEach(d => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

// Pre-configure the 3 DVRs from the user's images
if (!fs.existsSync(CONFIG_FILE)) {
  const defaultCfg = {
    dvrs: [
      {
        id: 'epcom_lb7',
        name: 'Epcom - LB7TURBOKIT4P',
        brand: 'hikvision',
        ip: '192.168.1.100',
        httpPort: 80,
        rtspPort: 554,
        username: 'admin',
        password: 'admin123',
        channels: 4,
        cameras: [
          { id: 'epcom_ch1', name: 'Entrada Principal', channel: 1, enabled: true },
          { id: 'epcom_ch2', name: 'Área Trasera',      channel: 2, enabled: true },
          { id: 'epcom_ch3', name: 'Pasillo',           channel: 3, enabled: true },
          { id: 'epcom_ch4', name: 'Estacionamiento',   channel: 4, enabled: true }
        ]
      },
      {
        id: 'dahua_xvr',
        name: 'Dahua - DH-XVR1B08-I',
        brand: 'dahua',
        ip: '192.168.1.101',
        httpPort: 80,
        rtspPort: 554,
        username: 'admin',
        password: 'admin123',
        channels: 8,
        cameras: [
          { id: 'dahua_ch1', name: 'Cámara 1', channel: 1, enabled: true  },
          { id: 'dahua_ch2', name: 'Cámara 2', channel: 2, enabled: true  },
          { id: 'dahua_ch3', name: 'Cámara 3', channel: 3, enabled: true  },
          { id: 'dahua_ch4', name: 'Cámara 4', channel: 4, enabled: true  },
          { id: 'dahua_ch5', name: 'Cámara 5', channel: 5, enabled: false },
          { id: 'dahua_ch6', name: 'Cámara 6', channel: 6, enabled: false },
          { id: 'dahua_ch7', name: 'Cámara 7', channel: 7, enabled: false },
          { id: 'dahua_ch8', name: 'Cámara 8', channel: 8, enabled: false }
        ]
      },
      {
        id: 'avr_7904',
        name: 'AVR - 7904T-NH',
        brand: 'generic',
        ip: '192.168.1.102',
        httpPort: 80,
        rtspPort: 554,
        username: 'admin',
        password: 'admin123',
        channels: 4,
        cameras: [
          { id: 'avr_ch1', name: 'Zona A', channel: 1, enabled: true },
          { id: 'avr_ch2', name: 'Zona B', channel: 2, enabled: true },
          { id: 'avr_ch3', name: 'Zona C', channel: 3, enabled: true },
          { id: 'avr_ch4', name: 'Zona D', channel: 4, enabled: true }
        ]
      }
    ]
  };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(defaultCfg, null, 2));
}

// ─── ACTIVE STREAMS MAP ────────────────────────────────────────────────────
const activeStreams = new Map(); // cameraId -> { process, startedAt }

// ─── MIDDLEWARE ────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/streams', express.static(STREAMS_DIR, {
  setHeaders: (res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Cache-Control', 'no-cache');
  }
}));

// ─── AUTH MIDDLEWARE ───────────────────────────────────────────────────────
function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Token requerido' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Token inválido o expirado' });
  }
}

// ─── AUTH ROUTES ───────────────────────────────────────────────────────────
app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  if (username === ADMIN_USER && password === ADMIN_PASS) {
    const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ success: true, token, username });
  } else {
    res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos' });
  }
});

app.post('/api/verify', requireAuth, (req, res) => {
  res.json({ success: true, user: req.user });
});

// ─── DVR CONFIG ROUTES ─────────────────────────────────────────────────────
app.get('/api/dvrs', requireAuth, (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')));
  } catch {
    res.json({ dvrs: [] });
  }
});

app.put('/api/dvrs', requireAuth, (req, res) => {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(req.body, null, 2));
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Error guardando configuración' });
  }
});

// ─── RTSP URL BUILDER ──────────────────────────────────────────────────────
function buildRtspUrl(dvr, channel, opts = {}) {
  const { isPlayback = false, startTime = null, endTime = null, substream = false } = opts;
  const { brand, ip, rtspPort, username, password } = dvr;
  const creds = `${encodeURIComponent(username)}:${encodeURIComponent(password)}`;
  const sub = substream ? 1 : 0;

  switch (brand) {
    case 'hikvision':
    case 'epcom': {
      // Hikvision: ch1→101, ch2→201, substream: 102, 202
      const track = channel * 100 + (substream ? 2 : 1);
      if (isPlayback && startTime) {
        const s = toHikTime(startTime);
        const e = endTime ? `&endtime=${toHikTime(endTime)}` : '';
        return `rtsp://${creds}@${ip}:${rtspPort}/Streaming/tracks/${track}?starttime=${s}${e}`;
      }
      return `rtsp://${creds}@${ip}:${rtspPort}/Streaming/Channels/${track}`;
    }
    case 'dahua': {
      if (isPlayback && startTime) {
        const s = encodeURIComponent(toDahuaTime(startTime));
        const e = endTime ? `&endtime=${encodeURIComponent(toDahuaTime(endTime))}` : '';
        return `rtsp://${creds}@${ip}:${rtspPort}/cam/realmonitor?channel=${channel}&subtype=${sub}&starttime=${s}${e}`;
      }
      return `rtsp://${creds}@${ip}:${rtspPort}/cam/realmonitor?channel=${channel}&subtype=${sub}`;
    }
    default: { // generic / avr
      const ch = String(channel).padStart(2, '0');
      if (isPlayback && startTime) {
        const s = toHikTime(startTime);
        return `rtsp://${creds}@${ip}:${rtspPort}/ch${ch}?starttime=${s}`;
      }
      return `rtsp://${creds}@${ip}:${rtspPort}/ch${ch}`;
    }
  }
}

function toHikTime(iso) {
  // 2024-01-15T10:30:00 → 20240115T103000Z
  return new Date(iso).toISOString().replace(/[-:.]/g, '').slice(0, 15) + 'Z';
}

function toDahuaTime(iso) {
  // 2024-01-15T10:30:00 → 2024-01-15 10:30:00
  return new Date(iso).toISOString().replace('T', ' ').slice(0, 19);
}

// ─── STREAM ROUTES ─────────────────────────────────────────────────────────
app.post('/api/stream/start', requireAuth, (req, res) => {
  const { cameraId, rtspUrl } = req.body || {};
  if (!cameraId || !rtspUrl) {
    return res.status(400).json({ error: 'cameraId y rtspUrl son requeridos' });
  }

  // Kill existing stream for this camera
  stopStreamById(cameraId);

  const streamDir = path.join(STREAMS_DIR, cameraId);
  fs.mkdirSync(streamDir, { recursive: true });

  // Clean old segments
  try {
    fs.readdirSync(streamDir).forEach(f => fs.unlinkSync(path.join(streamDir, f)));
  } catch {}

  const m3u8 = path.join(streamDir, 'live.m3u8');

  const ffArgs = [
    '-loglevel',   'warning',
    '-rtsp_transport', 'tcp',
    '-i',          rtspUrl,
    '-c:v',        'libx264',
    '-preset',     'ultrafast',
    '-tune',       'zerolatency',
    '-profile:v',  'baseline',
    '-level',      '3.0',
    '-pix_fmt',    'yuv420p',
    '-g',          '30',
    '-sc_threshold', '0',
    '-hls_time',   '2',
    '-hls_list_size', '6',
    '-hls_flags',  'delete_segments+append_list',
    '-hls_segment_filename', path.join(streamDir, 'seg%05d.ts'),
    '-f',          'hls',
    m3u8
  ];

  let ffmpeg;
  try {
    ffmpeg = spawn('ffmpeg', ffArgs);
  } catch (e) {
    return res.status(500).json({ error: 'FFmpeg no encontrado. Ver README para instalarlo.' });
  }

  activeStreams.set(cameraId, { process: ffmpeg, startedAt: Date.now(), rtspUrl });

  let responded = false;

  const checkM3u8 = setInterval(() => {
    if (fs.existsSync(m3u8)) {
      const content = fs.readFileSync(m3u8, 'utf8');
      if (content.includes('.ts') && !responded) {
        responded = true;
        clearInterval(checkM3u8);
        clearTimeout(failTimeout);
        res.json({ success: true, url: `/streams/${cameraId}/live.m3u8` });
      }
    }
  }, 500);

  const failTimeout = setTimeout(() => {
    clearInterval(checkM3u8);
    if (!responded) {
      responded = true;
      stopStreamById(cameraId);
      res.status(504).json({
        error: 'Tiempo agotado. Verifica: IP del DVR, credenciales, URL RTSP y que FFmpeg esté instalado.'
      });
    }
  }, 20000);

  ffmpeg.on('error', () => {
    clearInterval(checkM3u8);
    clearTimeout(failTimeout);
    if (!responded) {
      responded = true;
      res.status(500).json({ error: 'No se pudo iniciar FFmpeg. Asegúrate de instalarlo.' });
    }
  });

  ffmpeg.on('close', () => {
    activeStreams.delete(cameraId);
  });
});

app.post('/api/stream/stop', requireAuth, (req, res) => {
  stopStreamById(req.body?.cameraId);
  res.json({ success: true });
});

app.get('/api/stream/active', requireAuth, (req, res) => {
  const result = {};
  activeStreams.forEach((v, k) => {
    result[k] = { startedAt: v.startedAt, rtspUrl: v.rtspUrl };
  });
  res.json(result);
});

// Build RTSP URL from DVR config
app.post('/api/rtsp-url', requireAuth, (req, res) => {
  const { dvrId, channel, isPlayback, startTime, endTime, substream } = req.body || {};
  try {
    const cfg  = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    const dvr  = cfg.dvrs.find(d => d.id === dvrId);
    if (!dvr) return res.status(404).json({ error: 'DVR no encontrado' });
    const url = buildRtspUrl(dvr, channel, { isPlayback, startTime, endTime, substream });
    res.json({ success: true, url });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── SYSTEM ROUTE ──────────────────────────────────────────────────────────
app.get('/api/system', requireAuth, (req, res) => {
  const mem = process.memoryUsage();
  res.json({
    version: '1.0.0',
    activeStreams: activeStreams.size,
    uptime: Math.floor(process.uptime()),
    memoryMB: Math.round(mem.rss / 1024 / 1024),
    node: process.version,
    platform: process.platform
  });
});

// ─── HELPERS ───────────────────────────────────────────────────────────────
function stopStreamById(cameraId) {
  if (!cameraId) return;
  const entry = activeStreams.get(cameraId);
  if (entry) {
    try { entry.process.kill('SIGKILL'); } catch {}
    activeStreams.delete(cameraId);
  }
}

// ─── SPA FALLBACK ──────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api/') && !req.path.startsWith('/streams/')) {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
});

// ─── CLEANUP ON EXIT ───────────────────────────────────────────────────────
['SIGINT', 'SIGTERM'].forEach(sig => {
  process.on(sig, () => {
    console.log('\n🛑 Deteniendo streams activos...');
    activeStreams.forEach(({ process: p }) => { try { p.kill('SIGKILL'); } catch {} });
    process.exit(0);
  });
});

// ─── START ─────────────────────────────────────────────────────────────────
server.listen(PORT, '0.0.0.0', () => {
  console.log('\n╔══════════════════════════════════════════╗');
  console.log('║   🎥  DVR VIEWER — Centro de Vigilancia  ║');
  console.log('╠══════════════════════════════════════════╣');
  console.log(`║  URL:       http://localhost:${PORT}           ║`);
  console.log(`║  Usuario:   ${ADMIN_USER}                          ║`);
  console.log(`║  Contraseña: ${ADMIN_PASS}                   ║`);
  console.log('╚══════════════════════════════════════════╝\n');
});
