/* ═══════════════════════════════════════════════════
   DVR VIEWER — Frontend Application
   ═══════════════════════════════════════════════════ */

'use strict';

// ─── STATE ───────────────────────────────────────────────────────
const state = {
  token:         null,
  username:      null,
  dvrs:          [],
  currentLayout: 4,
  currentDvrFilter: 'all',
  hlsInstances:  {},     // cameraId → Hls instance
  currentStreams: {},    // cameraId → { url, status }
  playbackHls:   null,
  fullscreenHls: null,
  currentRtspUrl: null,
  currentPlaybackCam: null
};

// ─── API HELPER ──────────────────────────────────────────────────
const api = {
  async req(method, url, body = null) {
    const opts = {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(state.token ? { Authorization: `Bearer ${state.token}` } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    };
    const res = await fetch(url, opts);
    if (res.status === 401 && url !== '/api/login') {
      logout(false);
      throw new Error('Unauthorized');
    }
    return res.json();
  },
  login:       (u, p)       => api.req('POST', '/api/login',        { username: u, password: p }),
  verify:      ()           => api.req('POST', '/api/verify'),
  getDvrs:     ()           => api.req('GET',  '/api/dvrs'),
  saveDvrs:    (data)       => api.req('PUT',  '/api/dvrs',         data),
  startStream: (id, rtsp)   => api.req('POST', '/api/stream/start', { cameraId: id, rtspUrl: rtsp }),
  stopStream:  (id)         => api.req('POST', '/api/stream/stop',  { cameraId: id }),
  activeStreams: ()          => api.req('GET',  '/api/stream/active'),
  rtspUrl:     (body)       => api.req('POST', '/api/rtsp-url',     body),
  system:      ()           => api.req('GET',  '/api/system')
};

// ─── INIT ────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Clock
  startClock();

  // Check saved session
  const token    = localStorage.getItem('dvr_token');
  const username = localStorage.getItem('dvr_username');
  if (token && username) {
    state.token    = token;
    state.username = username;
    initApp();
  } else {
    showPage('login');
  }

  // Login form
  document.getElementById('login-form').addEventListener('submit', handleLogin);

  // Fullscreen close on Esc
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeFullscreen();
      closeDvrModal();
    }
  });
});

// ─── CLOCK ───────────────────────────────────────────────────────
function startClock() {
  const clockEl = document.getElementById('system-clock');
  const dateEl  = document.getElementById('system-date');

  function tick() {
    const now = new Date();
    clockEl.textContent = now.toLocaleTimeString('es-ES', { hour12: false });
    dateEl.textContent  = now.toLocaleDateString('es-ES', {
      weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'
    }).toUpperCase();
  }
  tick();
  setInterval(tick, 1000);
}

// ─── AUTH ────────────────────────────────────────────────────────
async function handleLogin(e) {
  e.preventDefault();
  const btn      = document.getElementById('login-btn');
  const statusEl = document.getElementById('login-status');
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;

  btn.disabled    = true;
  btn.querySelector('span').textContent = 'VERIFICANDO...';
  statusEl.textContent = '';
  statusEl.className   = 'login-status';

  try {
    const data = await api.login(username, password);
    if (data.success) {
      state.token    = data.token;
      state.username = data.username;
      localStorage.setItem('dvr_token',    data.token);
      localStorage.setItem('dvr_username', data.username);
      statusEl.textContent = '✓ Acceso autorizado';
      statusEl.className   = 'login-status success';
      setTimeout(initApp, 600);
    } else {
      statusEl.textContent = '✗ ' + (data.error || 'Credenciales incorrectas');
      statusEl.className   = 'login-status error';
    }
  } catch {
    statusEl.textContent = '✗ Error de conexión con el servidor';
    statusEl.className   = 'login-status error';
  } finally {
    btn.disabled = false;
    btn.querySelector('span').textContent = 'ACCEDER AL SISTEMA';
  }
}

function logout(redirect = true) {
  // Stop all streams
  Object.keys(state.hlsInstances).forEach(id => destroyHls(id));
  if (state.playbackHls)   { state.playbackHls.destroy();   state.playbackHls = null; }
  if (state.fullscreenHls) { state.fullscreenHls.destroy(); state.fullscreenHls = null; }

  state.token    = null;
  state.username = null;
  state.dvrs     = [];
  state.currentStreams = {};
  state.hlsInstances   = {};

  localStorage.removeItem('dvr_token');
  localStorage.removeItem('dvr_username');

  if (redirect) showPage('login');
}

function togglePass() {
  const inp = document.getElementById('password');
  inp.type  = inp.type === 'password' ? 'text' : 'password';
}

// ─── APP INIT ────────────────────────────────────────────────────
async function initApp() {
  showPage('app');
  document.getElementById('sidebar-username').textContent = state.username || 'admin';

  // Load DVR config
  await loadDvrs();
  navigate('live');
}

async function loadDvrs() {
  try {
    const data = await api.getDvrs();
    state.dvrs = data.dvrs || [];
  } catch {
    state.dvrs = [];
  }
}

// ─── PAGE / SECTION NAVIGATION ───────────────────────────────────
function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
  const target = name === 'login' ? 'login-page' : 'app-page';
  document.getElementById(target)?.classList.remove('hidden');
}

function navigate(section) {
  // Update nav active state
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.section === section);
  });

  // Update breadcrumb
  const titles = { live: 'EN VIVO', recordings: 'GRABACIONES', settings: 'CONFIGURACIÓN', status: 'ESTADO' };
  document.getElementById('page-title').textContent = titles[section] || section.toUpperCase();

  // Show section
  document.querySelectorAll('.content-section').forEach(el => el.classList.add('hidden'));
  document.getElementById(`${section}-section`)?.classList.remove('hidden');

  // Section-specific init
  if (section === 'live')       { renderLiveGrid(); }
  if (section === 'recordings') { initRecordingsSection(); }
  if (section === 'settings')   { renderDvrList(); }
  if (section === 'status')     { loadSystemStatus(); }
}

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('collapsed');
}

// ─── LIVE SECTION ────────────────────────────────────────────────
function setLayout(n) {
  state.currentLayout = n;
  document.querySelectorAll('.layout-btn').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.layout) === n);
  });
  const grid = document.getElementById('camera-grid');
  grid.className = `camera-grid layout-${n}`;
}

function filterDvr(dvrId) {
  state.currentDvrFilter = dvrId;
  document.querySelectorAll('.dvr-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.dvr === dvrId);
  });
  renderLiveGrid();
}

function renderLiveGrid() {
  // Rebuild DVR tabs
  const tabsEl = document.getElementById('dvr-tabs');
  tabsEl.innerHTML = `<button class="dvr-tab ${state.currentDvrFilter === 'all' ? 'active' : ''}" data-dvr="all" onclick="filterDvr('all')">Todas</button>`;
  state.dvrs.forEach(dvr => {
    const btn = document.createElement('button');
    btn.className = `dvr-tab${state.currentDvrFilter === dvr.id ? ' active' : ''}`;
    btn.dataset.dvr = dvr.id;
    btn.onclick = () => filterDvr(dvr.id);
    btn.textContent = dvr.name;
    tabsEl.appendChild(btn);
  });

  // Collect cameras
  let cameras = [];
  state.dvrs.forEach(dvr => {
    if (state.currentDvrFilter !== 'all' && state.currentDvrFilter !== dvr.id) return;
    (dvr.cameras || []).forEach(cam => {
      if (cam.enabled) cameras.push({ ...cam, dvr });
    });
  });

  const grid = document.getElementById('camera-grid');
  grid.className = `camera-grid layout-${state.currentLayout}`;
  grid.innerHTML = '';

  if (cameras.length === 0) {
    grid.innerHTML = `
      <div class="grid-placeholder">
        <div class="placeholder-icon">⬡</div>
        <p>No hay cámaras habilitadas. Ve a <strong>Configuración</strong> para agregar DVRs.</p>
      </div>`;
    return;
  }

  cameras.forEach(cam => {
    grid.appendChild(buildCameraTile(cam));
  });

  // Update stream badge
  updateStreamBadge();
}

function buildCameraTile(cam) {
  const tile = document.createElement('div');
  tile.className = 'camera-tile';
  tile.id = `tile-${cam.id}`;
  tile.innerHTML = `
    <video id="video-${cam.id}" autoplay muted playsinline></video>
    <div class="tile-overlay">
      <div class="tile-top">
        <div class="tile-status offline" id="status-${cam.id}">
          <div class="tile-status-dot"></div>
          <span>OFFLINE</span>
        </div>
        <div class="tile-actions">
          <button class="tile-btn" onclick="openFullscreen('${cam.id}')" title="Pantalla completa">⛶</button>
          <button class="tile-btn" onclick="takeSnapshot('${cam.id}')" title="Captura">📷</button>
          <button class="tile-btn" onclick="refreshStream('${cam.id}')" title="Reconectar">↺</button>
          <button class="tile-btn" onclick="stopSingleStream('${cam.id}')" title="Detener">■</button>
        </div>
      </div>
      <div class="tile-bottom">
        <div>
          <div class="tile-name">${cam.name}</div>
          <div class="tile-dvr">${cam.dvr.name} · CH${cam.channel}</div>
        </div>
      </div>
    </div>
    <div class="tile-offline" id="offline-${cam.id}">
      <div class="tile-offline-icon">📷</div>
      <div class="tile-offline-text">Sin señal</div>
      <button class="btn-sm" style="margin-top:8px" onclick="startSingleStream('${cam.id}')">▶ Iniciar</button>
    </div>`;
  return tile;
}

// ─── STREAMING ────────────────────────────────────────────────────
async function startSingleStream(camId) {
  const cam = findCamera(camId);
  if (!cam) return;

  setTileLoading(camId);

  // Build RTSP URL from server
  let rtspUrl;
  try {
    const res = await api.rtspUrl({ dvrId: cam.dvr.id, channel: cam.channel });
    if (!res.success) throw new Error(res.error);
    rtspUrl = res.url;
  } catch (e) {
    setTileError(camId, 'Error generando URL RTSP');
    return;
  }

  try {
    const data = await api.startStream(camId, rtspUrl);
    if (data.success) {
      playHls(camId, data.url, rtspUrl);
      state.currentStreams[camId] = { url: data.url, rtspUrl };
    } else {
      setTileError(camId, data.error || 'Error iniciando stream');
    }
  } catch {
    setTileError(camId, 'Error de conexión con el servidor');
  }

  updateStreamBadge();
}

function playHls(camId, hlsUrl, rtspUrl) {
  const video = document.getElementById(`video-${camId}`);
  if (!video) return;

  // Destroy existing instance
  destroyHls(camId);

  if (typeof Hls === 'undefined') {
    setTileError(camId, 'HLS.js no cargó. Verifica la conexión a internet.');
    return;
  }

  if (Hls.isSupported()) {
    const hls = new Hls({
      enableWorker: true,
      lowLatencyMode: true,
      liveSyncDurationCount: 2,
      liveMaxLatencyDurationCount: 5,
      maxBufferLength: 10
    });
    hls.loadSource(hlsUrl);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      video.play().catch(() => {});
      setTileLive(camId);
    });
    hls.on(Hls.Events.ERROR, (_, data) => {
      if (data.fatal) {
        setTileError(camId, 'Stream interrumpido');
        destroyHls(camId);
        delete state.currentStreams[camId];
        updateStreamBadge();
      }
    });
    state.hlsInstances[camId] = hls;
  } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = hlsUrl;
    video.play().catch(() => {});
    setTileLive(camId);
  } else {
    setTileError(camId, 'Su navegador no soporta HLS');
  }
}

function destroyHls(camId) {
  if (state.hlsInstances[camId]) {
    try { state.hlsInstances[camId].destroy(); } catch {}
    delete state.hlsInstances[camId];
  }
}

async function stopSingleStream(camId) {
  destroyHls(camId);
  setTileOffline(camId);
  delete state.currentStreams[camId];
  try { await api.stopStream(camId); } catch {}
  updateStreamBadge();
}

async function refreshStream(camId) {
  await stopSingleStream(camId);
  setTimeout(() => startSingleStream(camId), 500);
}

async function startAllStreams() {
  const cams = getAllEnabledCameras();
  toast('info', `Iniciando ${cams.length} cámaras...`);
  for (const cam of cams) {
    await startSingleStream(cam.id);
    await sleep(300); // stagger to avoid overload
  }
}

async function stopAllStreams() {
  const ids = Object.keys(state.currentStreams);
  for (const id of ids) {
    await stopSingleStream(id);
  }
  toast('info', 'Todos los streams detenidos');
}

async function refreshAllStreams() {
  await stopAllStreams();
  setTimeout(startAllStreams, 800);
}

// ─── TILE STATE HELPERS ──────────────────────────────────────────
function setTileLoading(camId) {
  const tile = document.getElementById(`tile-${camId}`);
  if (!tile) return;
  tile.className = 'camera-tile';

  // Remove previous states
  removeEl(`offline-overlay-${camId}`);
  removeEl(`loading-overlay-${camId}`);
  removeEl(`error-overlay-${camId}`);

  const offline = document.getElementById(`offline-${camId}`);
  if (offline) offline.style.display = 'none';

  const loadEl = document.createElement('div');
  loadEl.className = 'tile-loading';
  loadEl.id = `loading-overlay-${camId}`;
  loadEl.innerHTML = `<div class="loading-spinner"></div><div class="loading-text">CONECTANDO...</div>`;
  tile.appendChild(loadEl);

  setStatusDot(camId, 'loading', 'CONECTANDO');
}

function setTileLive(camId) {
  removeEl(`loading-overlay-${camId}`);
  removeEl(`error-overlay-${camId}`);
  const offline = document.getElementById(`offline-${camId}`);
  if (offline) offline.style.display = 'none';
  const tile = document.getElementById(`tile-${camId}`);
  if (tile) tile.className = 'camera-tile streaming';
  setStatusDot(camId, 'live', 'EN VIVO');
}

function setTileError(camId, msg) {
  removeEl(`loading-overlay-${camId}`);
  removeEl(`error-overlay-${camId}`);
  const offline = document.getElementById(`offline-${camId}`);
  if (offline) offline.style.display = 'none';
  const tile = document.getElementById(`tile-${camId}`);
  if (tile) tile.className = 'camera-tile error';

  const errEl = document.createElement('div');
  errEl.className = 'tile-error';
  errEl.id = `error-overlay-${camId}`;
  errEl.innerHTML = `
    <div class="tile-error-icon">⚠</div>
    <div class="tile-error-msg">${msg}</div>
    <button class="tile-retry-btn" onclick="refreshStream('${camId}')">↺ Reintentar</button>`;
  tile.appendChild(errEl);
  setStatusDot(camId, 'error', 'ERROR');
  toast('error', `${camId}: ${msg}`);
}

function setTileOffline(camId) {
  removeEl(`loading-overlay-${camId}`);
  removeEl(`error-overlay-${camId}`);
  const offline = document.getElementById(`offline-${camId}`);
  if (offline) offline.style.display = '';
  const tile = document.getElementById(`tile-${camId}`);
  if (tile) tile.className = 'camera-tile';
  const video = document.getElementById(`video-${camId}`);
  if (video) { video.src = ''; video.load(); }
  setStatusDot(camId, 'offline', 'OFFLINE');
}

function setStatusDot(camId, status, label) {
  const el = document.getElementById(`status-${camId}`);
  if (!el) return;
  el.className = `tile-status ${status}`;
  el.querySelector('span').textContent = label;
}

function removeEl(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

// ─── FULLSCREEN ──────────────────────────────────────────────────
function openFullscreen(camId) {
  const cam = findCamera(camId);
  if (!cam) return;

  document.getElementById('fs-cam-name').textContent =
    `${cam.name} — ${cam.dvr.name} (CH${cam.channel})`;

  const modal = document.getElementById('fullscreen-modal');
  modal.classList.remove('hidden');

  const fsVideo = document.getElementById('fullscreen-video');
  if (state.currentStreams[camId]) {
    const hlsUrl = state.currentStreams[camId].url;
    if (state.fullscreenHls) { state.fullscreenHls.destroy(); state.fullscreenHls = null; }
    const hls = new Hls({ lowLatencyMode: true });
    hls.loadSource(hlsUrl);
    hls.attachMedia(fsVideo);
    hls.on(Hls.Events.MANIFEST_PARSED, () => fsVideo.play().catch(() => {}));
    state.fullscreenHls = hls;
    document.getElementById('fs-rtsp-url').textContent =
      state.currentStreams[camId].rtspUrl || '';
  }

  const fsTimer = setInterval(() => {
    document.getElementById('fs-time').textContent =
      new Date().toLocaleTimeString('es-ES', { hour12: false });
  }, 1000);
  modal._timer = fsTimer;
}

function closeFullscreen() {
  const modal = document.getElementById('fullscreen-modal');
  modal.classList.add('hidden');
  if (state.fullscreenHls) { state.fullscreenHls.destroy(); state.fullscreenHls = null; }
  const fsVideo = document.getElementById('fullscreen-video');
  fsVideo.src = '';
  clearInterval(modal._timer);
}

function takeFullscreenSnapshot() {
  const video = document.getElementById('fullscreen-video');
  captureVideoFrame(video, 'captura-fullscreen');
}

// ─── SNAPSHOT ───────────────────────────────────────────────────
function takeSnapshot(camId) {
  const video = document.getElementById(`video-${camId}`);
  captureVideoFrame(video, `captura-${camId}`);
}

function captureVideoFrame(video, filename) {
  if (!video || !video.videoWidth) {
    toast('warning', 'No hay video para capturar');
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width  = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  const link = document.createElement('a');
  link.download = `${filename}-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  toast('success', 'Captura guardada');
}

// ─── RECORDINGS SECTION ──────────────────────────────────────────
function initRecordingsSection() {
  const dvrSel = document.getElementById('rec-dvr');
  dvrSel.innerHTML = '<option value="">Seleccionar DVR...</option>';
  state.dvrs.forEach(dvr => {
    const opt = document.createElement('option');
    opt.value = dvr.id;
    opt.textContent = dvr.name;
    dvrSel.appendChild(opt);
  });

  // Default dates: last hour
  const now   = new Date();
  const oneHrAgo = new Date(now.getTime() - 3600000);
  document.getElementById('rec-start').value = toDatetimeLocal(oneHrAgo);
  document.getElementById('rec-end').value   = toDatetimeLocal(now);
}

function updateRecChannels() {
  const dvrId = document.getElementById('rec-dvr').value;
  const dvr = state.dvrs.find(d => d.id === dvrId);
  const chanSel = document.getElementById('rec-channel');
  chanSel.innerHTML = '<option value="">Seleccionar cámara...</option>';
  if (dvr) {
    (dvr.cameras || []).forEach(cam => {
      const opt = document.createElement('option');
      opt.value = cam.channel;
      opt.textContent = `${cam.name} (Canal ${cam.channel})`;
      chanSel.appendChild(opt);
    });
  }
}

async function generatePlaybackUrl() {
  const dvrId     = document.getElementById('rec-dvr').value;
  const channel   = document.getElementById('rec-channel').value;
  const startTime = document.getElementById('rec-start').value;
  const endTime   = document.getElementById('rec-end').value;
  const substream = document.getElementById('rec-substream').value === '1';

  if (!dvrId || !channel) {
    toast('warning', 'Selecciona un DVR y un canal');
    return;
  }

  try {
    const res = await api.rtspUrl({
      dvrId, channel: Number(channel),
      isPlayback: true, startTime, endTime, substream
    });

    if (res.success) {
      state.currentRtspUrl = res.url;
      document.getElementById('rtsp-url-text').textContent = res.url;
      document.getElementById('rtsp-url-box').classList.remove('hidden');

      const cam = findCameraByDvrChannel(dvrId, Number(channel));
      if (cam) {
        state.currentPlaybackCam = cam;
        document.getElementById('player-cam-name').textContent =
          `${cam.name} — ${cam.dvr.name}`;
      }

      toast('success', 'URL generada. Presiona Reproducir.');
    } else {
      toast('error', res.error || 'Error generando URL');
    }
  } catch {
    toast('error', 'Error de comunicación con el servidor');
  }
}

async function startPlayback() {
  const dvrId     = document.getElementById('rec-dvr').value;
  const channel   = document.getElementById('rec-channel').value;
  const startTime = document.getElementById('rec-start').value;
  const endTime   = document.getElementById('rec-end').value;
  const substream = document.getElementById('rec-substream').value === '1';

  if (!dvrId || !channel) {
    toast('warning', 'Selecciona un DVR y un canal primero');
    return;
  }

  // Generate URL if not done
  if (!state.currentRtspUrl) {
    await generatePlaybackUrl();
  }

  const rtspUrl = state.currentRtspUrl;
  if (!rtspUrl) return;

  const pbCamId = `playback_${dvrId}_ch${channel}`;

  // Stop existing playback
  stopPlayback();

  toast('info', 'Iniciando reproducción de grabación...');

  try {
    const data = await api.startStream(pbCamId, rtspUrl);
    if (data.success) {
      const video = document.getElementById('playback-video');
      document.getElementById('player-placeholder').style.display = 'none';
      video.classList.remove('hidden');

      if (state.playbackHls) { state.playbackHls.destroy(); state.playbackHls = null; }

      if (Hls.isSupported()) {
        const hls = new Hls({ liveSyncDurationCount: 3 });
        hls.loadSource(data.url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
        hls.on(Hls.Events.ERROR, (_, d) => {
          if (d.fatal) {
            toast('error', 'Error en reproducción. El DVR puede no tener grabación en ese horario.');
          }
        });
        state.playbackHls = hls;
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = data.url;
        video.play().catch(() => {});
      }

      toast('success', 'Reproduciendo grabación');
    } else {
      toast('error', data.error || 'Error iniciando reproducción');
    }
  } catch {
    toast('error', 'Error de conexión con el servidor');
  }
}

function stopPlayback() {
  if (state.playbackHls) { state.playbackHls.destroy(); state.playbackHls = null; }
  const video = document.getElementById('playback-video');
  video.src = '';
  video.classList.add('hidden');
  document.getElementById('player-placeholder').style.display = '';
}

async function startLiveFromRec() {
  const dvrId   = document.getElementById('rec-dvr').value;
  const channel = document.getElementById('rec-channel').value;
  if (!dvrId || !channel) { toast('warning', 'Selecciona DVR y canal'); return; }

  const cam = findCameraByDvrChannel(dvrId, Number(channel));
  if (cam) {
    navigate('live');
    setTimeout(() => startSingleStream(cam.id), 500);
  }
}

function copyRtspUrl() {
  const url = document.getElementById('rtsp-url-text').textContent;
  navigator.clipboard.writeText(url)
    .then(() => toast('success', 'URL copiada al portapapeles'))
    .catch(() => toast('error', 'No se pudo copiar'));
}

function togglePlayerFullscreen() {
  const container = document.getElementById('player-container');
  if (!document.fullscreenElement) {
    container.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
}

function takePlayerSnapshot() {
  const video = document.getElementById('playback-video');
  captureVideoFrame(video, 'captura-grabacion');
}

// ─── SETTINGS / DVR MANAGEMENT ──────────────────────────────────
function renderDvrList() {
  const container = document.getElementById('dvr-list');
  if (state.dvrs.length === 0) {
    container.innerHTML = `
      <div class="grid-placeholder" style="grid-column:1/-1">
        <div class="placeholder-icon">⬡</div>
        <p>No hay DVRs configurados. Haga clic en "+ Agregar DVR".</p>
      </div>`;
    return;
  }

  container.innerHTML = state.dvrs.map(dvr => `
    <div class="dvr-card">
      <div class="dvr-card-header">
        <div class="dvr-card-name">${dvr.name}</div>
        <span class="dvr-card-brand">${brandLabel(dvr.brand)}</span>
      </div>
      <div class="dvr-card-info">
        <div class="info-item">
          <label>DIRECCIÓN IP</label>
          <span>${dvr.ip}</span>
        </div>
        <div class="info-item">
          <label>PUERTOS</label>
          <span>RTSP:${dvr.rtspPort || 554} HTTP:${dvr.httpPort || 80}</span>
        </div>
        <div class="info-item">
          <label>USUARIO DVR</label>
          <span>${dvr.username || 'admin'}</span>
        </div>
        <div class="info-item">
          <label>CANALES</label>
          <span>${dvr.channels || '?'} canales</span>
        </div>
      </div>
      <div class="dvr-cameras-list">
        <h4>CÁMARAS</h4>
        <div class="cam-badges">
          ${(dvr.cameras || []).map(cam =>
            `<span class="cam-badge ${cam.enabled ? 'enabled' : ''}">${cam.name}</span>`
          ).join('')}
        </div>
      </div>
      <div class="dvr-card-actions">
        <button class="btn-action" onclick="showEditDvrForm('${dvr.id}')">✏ Editar</button>
        <button class="btn-action btn-danger" onclick="deleteDvr('${dvr.id}')">✕ Eliminar</button>
      </div>
    </div>`).join('');
}

function brandLabel(brand) {
  const labels = {
    hikvision: 'HIKVISION/EPCOM',
    dahua: 'DAHUA',
    generic: 'GENÉRICO/AVR'
  };
  return labels[brand] || brand?.toUpperCase() || '—';
}

function showAddDvrForm() {
  document.getElementById('modal-dvr-title').textContent = 'Agregar DVR';
  document.getElementById('dvr-edit-id').value = '';
  document.getElementById('dvr-form').reset();
  document.getElementById('dvr-modal').classList.remove('hidden');
}

function showEditDvrForm(dvrId) {
  const dvr = state.dvrs.find(d => d.id === dvrId);
  if (!dvr) return;

  document.getElementById('modal-dvr-title').textContent = 'Editar DVR';
  document.getElementById('dvr-edit-id').value    = dvr.id;
  document.getElementById('dvr-name').value        = dvr.name;
  document.getElementById('dvr-brand').value       = dvr.brand;
  document.getElementById('dvr-ip').value          = dvr.ip;
  document.getElementById('dvr-rtsp-port').value   = dvr.rtspPort || 554;
  document.getElementById('dvr-http-port').value   = dvr.httpPort || 80;
  document.getElementById('dvr-channels').value    = dvr.channels || 4;
  document.getElementById('dvr-username').value    = dvr.username || 'admin';
  document.getElementById('dvr-password').value    = dvr.password || '';

  document.getElementById('dvr-modal').classList.remove('hidden');
}

function closeDvrModal() {
  document.getElementById('dvr-modal').classList.add('hidden');
}

async function saveDvr(e) {
  e.preventDefault();

  const editId   = document.getElementById('dvr-edit-id').value;
  const name     = document.getElementById('dvr-name').value.trim();
  const brand    = document.getElementById('dvr-brand').value;
  const ip       = document.getElementById('dvr-ip').value.trim();
  const rtspPort = Number(document.getElementById('dvr-rtsp-port').value);
  const httpPort = Number(document.getElementById('dvr-http-port').value);
  const channels = Number(document.getElementById('dvr-channels').value);
  const username = document.getElementById('dvr-username').value.trim();
  const password = document.getElementById('dvr-password').value;

  // Build cameras array
  const cameras = Array.from({ length: channels }, (_, i) => ({
    id: `${editId || name.toLowerCase().replace(/\s+/g, '_')}_ch${i + 1}`,
    name: `Cámara ${i + 1}`,
    channel: i + 1,
    enabled: true
  }));

  if (editId) {
    const idx = state.dvrs.findIndex(d => d.id === editId);
    if (idx !== -1) {
      // Preserve existing camera names if count matches
      const old = state.dvrs[idx];
      cameras.forEach((cam, i) => {
        if (old.cameras?.[i]) {
          cam.id      = old.cameras[i].id;
          cam.name    = old.cameras[i].name;
          cam.enabled = old.cameras[i].enabled;
        }
      });
      state.dvrs[idx] = { ...state.dvrs[idx], name, brand, ip, rtspPort, httpPort, channels, username, password, cameras };
    }
  } else {
    const newId = `dvr_${Date.now()}`;
    cameras.forEach((cam, i) => { cam.id = `${newId}_ch${i + 1}`; });
    state.dvrs.push({ id: newId, name, brand, ip, rtspPort, httpPort, channels, username, password, cameras });
  }

  try {
    await api.saveDvrs({ dvrs: state.dvrs });
    toast('success', editId ? 'DVR actualizado' : 'DVR agregado');
    closeDvrModal();
    renderDvrList();
  } catch {
    toast('error', 'Error guardando la configuración');
  }
}

async function deleteDvr(dvrId) {
  if (!confirm('¿Eliminar este DVR y todas sus cámaras?')) return;
  state.dvrs = state.dvrs.filter(d => d.id !== dvrId);
  try {
    await api.saveDvrs({ dvrs: state.dvrs });
    toast('success', 'DVR eliminado');
    renderDvrList();
  } catch {
    toast('error', 'Error eliminando DVR');
  }
}

// ─── STATUS SECTION ───────────────────────────────────────────────
async function loadSystemStatus() {
  try {
    const [sys, active] = await Promise.all([api.system(), api.activeStreams()]);

    document.getElementById('st-streams').textContent = sys.activeStreams ?? '—';
    document.getElementById('st-uptime').textContent  = formatUptime(sys.uptime);
    document.getElementById('st-memory').textContent  = sys.memoryMB + ' MB';
    document.getElementById('st-node').textContent    = sys.node || '—';

    // Active streams list
    const listEl = document.getElementById('active-streams-list');
    const keys   = Object.keys(active);
    if (keys.length === 0) {
      listEl.innerHTML = '<p class="text-muted">No hay streams activos</p>';
    } else {
      listEl.innerHTML = keys.map(k => `
        <div class="stream-item">
          <span class="stream-item-id">${k}</span>
          <span class="stream-item-info">${timeSince(active[k].startedAt)}</span>
          <button class="btn-sm" onclick="stopSingleStream('${k}'); loadSystemStatus();">■ Detener</button>
        </div>`).join('');
    }

    // DVR list
    const dvrsEl = document.getElementById('status-dvrs');
    if (state.dvrs.length === 0) {
      dvrsEl.innerHTML = '<p class="text-muted">No hay DVRs configurados</p>';
    } else {
      dvrsEl.innerHTML = state.dvrs.map(dvr => `
        <div class="stream-item">
          <span class="stream-item-id">${dvr.name}</span>
          <span class="stream-item-info">${dvr.ip} · ${dvr.brand}</span>
          <span class="stream-item-info">${dvr.cameras?.filter(c => c.enabled).length || 0} cámaras</span>
        </div>`).join('');
    }

    // Update badge
    document.getElementById('active-streams-label').textContent =
      `${sys.activeStreams} stream${sys.activeStreams !== 1 ? 's' : ''}`;
  } catch {
    toast('error', 'Error cargando estado del sistema');
  }
}

function updateStreamBadge() {
  const count = Object.keys(state.currentStreams).length;
  document.getElementById('stream-count-badge').textContent = count;
  document.getElementById('active-streams-label').textContent =
    `${count} stream${count !== 1 ? 's' : ''}`;
}

// ─── HELPERS ─────────────────────────────────────────────────────
function findCamera(camId) {
  for (const dvr of state.dvrs) {
    const cam = (dvr.cameras || []).find(c => c.id === camId);
    if (cam) return { ...cam, dvr };
  }
  return null;
}

function findCameraByDvrChannel(dvrId, channel) {
  const dvr = state.dvrs.find(d => d.id === dvrId);
  if (!dvr) return null;
  const cam = dvr.cameras?.find(c => c.channel === channel);
  return cam ? { ...cam, dvr } : null;
}

function getAllEnabledCameras() {
  const cams = [];
  state.dvrs.forEach(dvr => {
    (dvr.cameras || []).filter(c => c.enabled).forEach(cam => {
      cams.push({ ...cam, dvr });
    });
  });
  return cams;
}

function toDatetimeLocal(date) {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function formatUptime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}h ${m}m ${s}s`;
}

function timeSince(ms) {
  const sec = Math.floor((Date.now() - ms) / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  return `${min}m ${sec % 60}s`;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ─── TOAST SYSTEM ─────────────────────────────────────────────────
function toast(type, message, duration = 4000) {
  const icons = { success: '✓', error: '✕', info: 'ℹ', warning: '⚠' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${icons[type] || '•'}</span><span>${message}</span>`;
  document.getElementById('toast-container').appendChild(el);
  setTimeout(() => {
    el.style.animation = 'fadeOut 0.3s ease forwards';
    setTimeout(() => el.remove(), 300);
  }, duration);
}
