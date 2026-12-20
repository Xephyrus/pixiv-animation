const form = document.getElementById('downloadForm');
const logEl = document.getElementById('downloadLog');
const startBtn = document.getElementById('startBtn');
const fetchMetaBtn = document.getElementById('fetchMetaBtn');
const statusEl = document.getElementById('downloadStatus');
const progressEl = document.getElementById('downloadProgress');
const progressBar = document.getElementById('downloadProgressBar');
const progressWrap = document.getElementById('downloadProgressBarWrap');
const progressText = document.getElementById('downloadProgressText');

function setStatus(message, state) {
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.dataset.state = state;
}

// 人物名称属于单个作品的信息，不做本地缓存填充，避免串到其它作品
for (const key of ['id', 'cookie', 'proxyPort']) {
  const el = document.getElementById(key);
  const saved = localStorage.getItem('pixiv-anim-' + key);
  if (el && saved) el.value = saved;
  el?.addEventListener('change', () => localStorage.setItem('pixiv-anim-' + key, el.value));
}
localStorage.removeItem('pixiv-anim-character');

let stickLogToBottom = true;

function isLogNearBottom(threshold = 80) {
  if (!logEl) return true;
  return logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight <= threshold;
}

function scrollLogToBottom(force = false) {
  if (!logEl) return;
  if (!force && !stickLogToBottom) return;
  logEl.scrollTop = logEl.scrollHeight;
}

if (logEl) {
  logEl.addEventListener(
    'scroll',
    () => {
      stickLogToBottom = isLogNearBottom();
    },
    { passive: true },
  );
}

function appendLog(message, cls = '') {
  if (logEl.dataset.empty !== '0') {
    logEl.textContent = '';
    logEl.dataset.empty = '0';
  }
  const line = document.createElement('div');
  line.className = 'download-log-line' + (cls ? ' ' + cls : '');
  if (cls === 'download-log-ok' || cls === 'download-log-err') {
    const marker = document.createElement('span');
    marker.className = 'download-log-marker';
    marker.setAttribute('aria-hidden', 'true');
    marker.textContent = cls === 'download-log-ok' ? '✓' : '!';
    line.appendChild(marker);
  }
  const text = document.createElement('span');
  text.textContent = message;
  line.appendChild(text);
  logEl.appendChild(line);
  scrollLogToBottom();
}

function clearLog() {
  logEl.textContent = '';
  logEl.dataset.empty = '0';
  stickLogToBottom = true;
}

function cookieHasSession(cookie) {
  return /(?:^|;\s*)PHPSESSID=/i.test(cookie);
}

function warnIfCookieIncomplete(cookie) {
  if (!cookie || cookieHasSession(cookie)) return;
  appendLog('提示：这段 Cookie 不含 PHPSESSID（HttpOnly，document.cookie 读不到），受限作品会返回 404。请从 DevTools → Network → 任意请求的 Cookie 请求头复制完整值。');
}

function formatSize(bytes) {
  const value = Number(bytes) || 0;
  if (value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let index = 0;
  let size = value;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return (size >= 10 || index === 0 ? size.toFixed(0) : size.toFixed(1)) + ' ' + units[index];
}

/**
 * 进度按「已完成文件 + 进行中文件的已知字节占比」聚合，只升不降。
 * 文案展示整体完成/进行中/已接收字节，避免并发时在多个文件名之间跳动。
 *
 * @typedef {{ name: string, status: 'pending'|'active'|'done'|'skipped'|'error', bytes: number, totalBytes: number }} ProgressFile
 * @type {{ total: number, files: Map<number, ProgressFile>, phase: string, lastPercent: number, lastUiAt: number, pendingUi: number|null }}
 */
const progressState = {
  total: 0,
  files: new Map(),
  phase: 'download',
  lastPercent: 0,
  lastUiAt: 0,
  pendingUi: null,
};

function ensureFile(index, name = '') {
  const key = Number(index) || 0;
  if (key <= 0) return null;
  let file = progressState.files.get(key);
  if (!file) {
    file = { name: name || `文件 ${key}`, status: 'pending', bytes: 0, totalBytes: 0 };
    progressState.files.set(key, file);
  } else if (name) {
    file.name = name;
  }
  return file;
}

function setProgress(percent, text) {
  if (!progressEl) return;
  progressEl.hidden = false;
  const value = Math.max(0, Math.min(100, Number(percent) || 0));
  if (progressBar) progressBar.style.width = value.toFixed(1) + '%';
  if (progressWrap) progressWrap.setAttribute('aria-valuenow', String(Math.round(value)));
  if (progressText && text !== undefined) progressText.textContent = text;
}

function resetProgress() {
  if (progressState.pendingUi !== null) {
    clearTimeout(progressState.pendingUi);
    progressState.pendingUi = null;
  }
  progressState.total = 0;
  progressState.files.clear();
  progressState.phase = 'download';
  progressState.lastPercent = 0;
  progressState.lastUiAt = 0;
  if (!progressEl) return;
  progressEl.hidden = true;
  if (progressBar) progressBar.style.width = '0%';
  if (progressWrap) progressWrap.setAttribute('aria-valuenow', '0');
  if (progressText) progressText.textContent = '';
}

function computeProgress() {
  const total = progressState.total;
  if (total <= 0) {
    return { percent: 0, done: 0, active: 0, received: 0, knownTotal: 0 };
  }

  let done = 0;
  let active = 0;
  let partial = 0;
  let received = 0;
  let knownTotal = 0;

  for (const file of progressState.files.values()) {
    // curl 的已下载字节偶发会超过 Content-Length；展示与占比都按已知总量封顶。
    const totalBytes = Math.max(0, file.totalBytes);
    const bytes = Math.max(0, file.bytes);
    const cappedBytes = totalBytes > 0 ? Math.min(bytes, totalBytes) : bytes;
    received += cappedBytes;
    if (totalBytes > 0) knownTotal += totalBytes;

    if (file.status === 'done' || file.status === 'skipped' || file.status === 'error') {
      done += 1;
      continue;
    }
    if (file.status === 'active') {
      active += 1;
      if (totalBytes > 0) {
        // Cap below 1 until the file event marks completion.
        partial += Math.min(0.99, cappedBytes / totalBytes);
      }
    }
  }

  const raw = ((done + partial) / total) * 100;
  const percent = Math.max(progressState.lastPercent, Math.min(100, raw));
  return { percent, done, active, received, knownTotal };
}

function buildProgressLabel(stats) {
  if (progressState.phase === 'extract') {
    return '正在解压…';
  }

  const total = progressState.total;
  const parts = [`已完成 ${stats.done}/${total}`];
  if (stats.active > 0) {
    parts.push(`下载中 ${stats.active}`);
  }
  if (stats.received > 0) {
    parts.push(
      stats.knownTotal > 0
        ? `已接收 ${formatSize(stats.received)} / ${formatSize(stats.knownTotal)}`
        : `已接收 ${formatSize(stats.received)}`,
    );
  } else if (stats.done === 0 && stats.active === 0) {
    return `准备下载 ${total} 个文件`;
  }
  return parts.join(' · ');
}

function paintProgress(force = false) {
  const stats = computeProgress();
  const label = buildProgressLabel(stats);
  const now = performance.now();
  if (!force && now - progressState.lastUiAt < 200 && Math.abs(stats.percent - progressState.lastPercent) < 0.4) {
    if (progressState.pendingUi === null) {
      progressState.pendingUi = window.setTimeout(() => {
        progressState.pendingUi = null;
        paintProgress(true);
      }, 200);
    }
    return;
  }
  if (progressState.pendingUi !== null) {
    clearTimeout(progressState.pendingUi);
    progressState.pendingUi = null;
  }
  progressState.lastUiAt = now;
  progressState.lastPercent = stats.percent;
  setProgress(stats.percent, label);
}

function handleDownloadEvent(event) {
  switch (event.type) {
    case 'start': {
      const total = Math.max(0, Number(event.total) || 0);
      progressState.total = total;
      progressState.files.clear();
      progressState.phase = 'download';
      progressState.lastPercent = 0;
      setStatus('正在下载', 'running');
      paintProgress(true);
      appendLog(`开始下载：${event.title || event.id}（${total} 个文件）`);
      break;
    }
    case 'file': {
      const index = Number(event.index) || 0;
      const total = Number(event.total) || progressState.total;
      if (total > 0) progressState.total = total;
      const file = ensureFile(index, event.filename || '');
      if (!file) break;

      if (event.status === 'start') {
        if (file.status !== 'done' && file.status !== 'skipped' && file.status !== 'error') {
          file.status = 'active';
        }
        appendLog(`↓ ${event.filename}（${index}/${total}）`);
        paintProgress(true);
      } else if (event.status === 'skipped') {
        file.status = 'skipped';
        file.bytes = Math.max(file.bytes, Number(event.size) || file.bytes);
        if (event.size) file.totalBytes = Math.max(file.totalBytes, Number(event.size) || 0);
        appendLog(`跳过已存在：${event.filename}`);
        paintProgress(true);
      } else if (event.status === 'success') {
        file.status = 'done';
        const size = Number(event.size) || file.bytes;
        file.bytes = Math.max(file.bytes, size);
        file.totalBytes = Math.max(file.totalBytes, size);
        appendLog(`${event.filename} · ${formatSize(size)}`, 'download-log-ok');
        paintProgress(true);
      } else if (event.status === 'error') {
        file.status = 'error';
        appendLog(`${event.filename}：${event.error}`, 'download-log-err');
        paintProgress(true);
      }
      break;
    }
    case 'progress': {
      const index = Number(event.index) || 0;
      const total = Number(event.total) || progressState.total;
      if (total > 0) progressState.total = total;
      const file = ensureFile(index, event.filename || '');
      if (!file) break;
      if (file.status === 'done' || file.status === 'skipped' || file.status === 'error') break;

      file.status = 'active';
      const bytes = Math.max(0, Number(event.bytes) || 0);
      const totalBytes = Math.max(0, Number(event.totalBytes) || 0);
      // Bytes from curl can briefly reset on retry; keep the high-water mark.
      file.bytes = Math.max(file.bytes, bytes);
      if (totalBytes > 0) {
        file.totalBytes = Math.max(file.totalBytes, totalBytes);
      }
      paintProgress(false);
      break;
    }
    case 'phase':
      if (event.phase === 'extract') {
        progressState.phase = 'extract';
        progressState.lastPercent = Math.max(progressState.lastPercent, 99);
        paintProgress(true);
        appendLog(event.message || '正在解压…');
      } else if (event.message) {
        appendLog(event.message);
      }
      break;
    case 'info':
      if (event.message) appendLog(event.message);
      break;
    case 'error':
      appendLog(event.message || '下载失败', 'download-log-err');
      break;
    default:
      break;
  }
}

async function readDownloadStream(response, onEvent) {
  if (!response.body) {
    const text = await response.text();
    for (const chunk of text.split('\n\n')) {
      const line = chunk.split('\n').find((item) => item.startsWith('data:'));
      if (line) onEvent(JSON.parse(line.slice(5).trim()));
    }
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let separator;
    while ((separator = buffer.indexOf('\n\n')) >= 0) {
      const chunk = buffer.slice(0, separator);
      buffer = buffer.slice(separator + 2);
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload) continue;
        try {
          onEvent(JSON.parse(payload));
        } catch {
          // 忽略不完整的事件
        }
      }
    }
  }
}

function headers() {
  const h = { 'Content-Type': 'application/json' };
  const cookie = document.getElementById('cookie').value.trim();
  const proxyPort = document.getElementById('proxyPort').value.trim();
  if (cookie) h['X-Pixiv-Cookie'] = cookie;
  if (proxyPort) h['X-Proxy-Port'] = proxyPort;
  return h;
}

async function api(path, options = {}) {
  const res = await fetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.error || `请求失败 HTTP ${res.status}`);
  }
  return data.data ?? data;
}

fetchMetaBtn?.addEventListener('click', async () => {
  const id = document.getElementById('id').value.trim();
  const cookie = document.getElementById('cookie').value.trim();
  if (!id) {
    appendLog('请先填写作品 ID', 'download-log-err');
    setStatus('缺少作品 ID', 'error');
    return;
  }
  clearLog();
  resetProgress();
  warnIfCookieIncomplete(cookie);
  setStatus('正在查询', 'running');
  appendLog('正在请求 /api/illust/' + id + ' …');
  try {
    const illust = await api('/api/illust/' + encodeURIComponent(id), { headers: headers() });
    const body = illust.body || {};
    const type = body.illustType;
    appendLog(`illustType = ${type}（0 图片 / 1 漫画 / 2 动图）`, 'download-log-ok');
    appendLog(`title = ${body.title || ''}`);
    appendLog(`pageCount = ${body.pageCount ?? '-'}`);
    if (type === 2) {
      appendLog('正在请求 /api/ugoira_meta/' + id + ' …');
      const meta = await api('/api/ugoira_meta/' + encodeURIComponent(id), { headers: headers() });
      appendLog('originalSrc = ' + (meta.body?.originalSrc || ''), 'download-log-ok');
      appendLog('frames = ' + (meta.body?.frames?.length ?? 0));
    } else if (body.urls?.original) {
      appendLog('original = ' + body.urls.original, 'download-log-ok');
    }
    setStatus('查询完成', 'success');
  } catch (e) {
    appendLog(String(e.message || e), 'download-log-err');
    setStatus('查询失败', 'error');
  }
});

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = document.getElementById('id').value.trim();
  const cookie = document.getElementById('cookie').value.trim();
  const proxyPort = Number(document.getElementById('proxyPort').value || 0);
  const character = document.getElementById('character').value.trim();
  const redownload = document.getElementById('redownload').checked;

  if (!id || !cookie) {
    appendLog('请填写作品 ID 与 Cookie', 'download-log-err');
    return;
  }
  if (redownload && !confirm('将清空该作品目录并重新下载，确定继续？')) {
    return;
  }

  clearLog();
  resetProgress();
  warnIfCookieIncomplete(cookie);
  startBtn.disabled = true;
  setStatus('正在下载', 'running');

  try {
    const response = await fetch('/api/download', {
      method: 'POST',
      headers: { ...headers(), Accept: 'text/event-stream' },
      body: JSON.stringify({ id, cookie, proxyPort, character, redownload }),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !contentType.includes('text/event-stream')) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `请求失败 HTTP ${response.status}`);
    }

    let result = null;
    let streamError = null;

    await readDownloadStream(response, (evt) => {
      if (evt.type === 'done') {
        result = evt.result || null;
        return;
      }
      if (evt.type === 'error') {
        streamError = evt.message || '下载失败';
        return;
      }
      handleDownloadEvent(evt);
    });

    if (streamError) throw new Error(streamError);
    if (!result) throw new Error('下载中断，未收到完成事件');

    const failCount = result.failCount ?? 0;
    progressState.phase = 'done';
    progressState.lastPercent = 100;
    setProgress(100, `完成：${result.fileCount} 个文件，失败 ${failCount}`);
    appendLog(
      `完成：illustType=${result.illustType}，成功 ${result.successCount}，失败 ${failCount}，文件 ${result.fileCount}`,
      failCount ? 'download-log-err' : 'download-log-ok',
    );
    setStatus(failCount ? '部分失败' : '下载完成', failCount ? 'error' : 'success');

    if (result.viewUrl) {
      const wrap = document.createElement('div');
      wrap.className = 'download-log-view';
      const a = document.createElement('a');
      a.className = 'btn-solid theme-primary download-log-view-btn';
      a.href = result.viewUrl;
      a.textContent = Number(result.illustType) === 2 ? '查看动画' : '查看作品';
      wrap.appendChild(a);
      logEl.appendChild(wrap);
      stickLogToBottom = true;
      requestAnimationFrame(() => {
        scrollLogToBottom(true);
        wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  } catch (e) {
    appendLog(String(e.message || e), 'download-log-err');
    setStatus('下载失败', 'error');
  } finally {
    startBtn.disabled = false;
  }
});
