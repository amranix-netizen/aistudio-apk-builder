const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { parseRequestPayload } = require('./multipart');
const { buildApk, ANDROID_HOME, BUILD_TOOLS_DIR } = require('./apkBuilder');

const PORT = parseInt(process.env.PORT || '3000', 10);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const BUILDS_DIR = path.resolve(__dirname, '..', 'builds');
const APKS_DIR = path.join(BUILDS_DIR, 'apks');
const UPLOADS_DIR = path.join(BUILDS_DIR, 'uploads');
const HISTORY_FILE = path.join(BUILDS_DIR, 'history.json');

fs.mkdirSync(APKS_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
};

const jobs = new Map();

function loadHistory() {
  try {
    if (!fs.existsSync(HISTORY_FILE)) return [];
    const list = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    if (!Array.isArray(list)) return [];
    return list.filter((item) => item && item.fileName && fs.existsSync(path.join(APKS_DIR, item.fileName)));
  } catch {
    return [];
  }
}

function saveHistory(list) {
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(list.slice(0, 30), null, 2), 'utf8');
}

function addHistoryItem(item) {
  const list = loadHistory();
  list.unshift({
    buildId: item.buildId,
    fileName: item.fileName,
    sizeBytes: item.sizeBytes,
    appName: item.appName,
    packageName: item.packageName,
    versionName: item.versionName,
    versionCode: item.versionCode,
    mode: item.mode,
    themeColor: item.themeColor,
    durationMs: item.durationMs,
    createdAt: item.createdAt,
    downloadUrl: `/api/download/${encodeURIComponent(item.fileName)}`,
  });
  saveHistory(list);
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function parseBool(val) {
  return val === true || val === 'true' || val === '1' || val === 'on';
}

function emitJobEvent(job, eventName, data) {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of job.clients) {
    try {
      client.write(payload);
    } catch {}
  }
}

function cleanupUploadedFiles(files) {
  for (const key of Object.keys(files || {})) {
    const f = files[key];
    if (f && f.path && fs.existsSync(f.path)) {
      try {
        fs.unlinkSync(f.path);
      } catch {}
    }
  }
}

function serveStatic(req, res, pathname) {
  const target = pathname === '/' ? '/index.html' : pathname;
  const safePath = path.normalize(target).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);

  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(fullPath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  try {
    // Health endpoint
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        status: 'ok',
        androidHome: ANDROID_HOME,
        buildTools: path.basename(BUILD_TOOLS_DIR),
        nodeVersion: process.version,
      });
    }

    // List build history
    if (req.method === 'GET' && pathname === '/api/builds') {
      return sendJson(res, 200, { builds: loadHistory() });
    }

    // Delete a build from history
    if (req.method === 'DELETE' && pathname.startsWith('/api/builds/')) {
      const buildId = decodeURIComponent(pathname.slice('/api/builds/'.length));
      const history = loadHistory();
      const target = history.find((b) => b.buildId === buildId);
      if (!target) {
        return sendJson(res, 404, { error: 'Riwayat build tidak ditemukan.' });
      }
      const apkPath = path.join(APKS_DIR, path.basename(target.fileName));
      if (fs.existsSync(apkPath)) {
        fs.unlinkSync(apkPath);
      }
      saveHistory(history.filter((b) => b.buildId !== buildId));
      return sendJson(res, 200, { deleted: true, buildId });
    }

    // Download generated APK
    if (req.method === 'GET' && pathname.startsWith('/api/download/')) {
      const rawName = decodeURIComponent(pathname.slice('/api/download/'.length));
      const safeName = path.basename(rawName);
      if (!safeName.endsWith('.apk')) {
        return sendJson(res, 400, { error: 'Nama file APK tidak valid.' });
      }
      const apkPath = path.join(APKS_DIR, safeName);
      if (!fs.existsSync(apkPath)) {
        return sendJson(res, 404, { error: 'File APK tidak ditemukan atau sudah dihapus.' });
      }
      const stat = fs.statSync(apkPath);
      res.writeHead(200, {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'Content-Length': stat.size,
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(apkPath).pipe(res);
      return;
    }

    // Start new APK build job
    if (req.method === 'POST' && pathname === '/api/build') {
      const { fields, files } = await parseRequestPayload(req, UPLOADS_DIR);
      const mode = ['url', 'zip', 'html'].includes(fields.mode) ? fields.mode : 'zip';

      if (mode === 'url' && !(fields.targetUrl || '').trim()) {
        cleanupUploadedFiles(files);
        return sendJson(res, 400, { error: 'Masukkan URL aplikasi Google AI Studio yang valid.' });
      }
      if (mode === 'zip' && !files.zipFile) {
        cleanupUploadedFiles(files);
        return sendJson(res, 400, { error: 'Unggah file .zip hasil ekspor Google AI Studio terlebih dahulu.' });
      }
      if (mode === 'html' && !(fields.htmlContent || '').trim()) {
        cleanupUploadedFiles(files);
        return sendJson(res, 400, { error: 'Tempel kode HTML aplikasi terlebih dahulu.' });
      }

      const jobId = crypto.randomBytes(8).toString('hex');
      const job = {
        jobId,
        status: 'running',
        progress: { step: 'init', percent: 5, message: 'Memulai proses kompilasi APK...' },
        logs: [{ step: 'init', percent: 5, message: 'Memulai proses kompilasi APK...' }],
        result: null,
        error: null,
        clients: new Set(),
      };
      jobs.set(jobId, job);

      // Run compilation asynchronously so SSE can stream live progress
      (async () => {
        try {
          const result = await buildApk(
            {
              mode,
              appName: fields.appName,
              packageName: fields.packageName,
              versionName: fields.versionName,
              versionCode: fields.versionCode,
              themeColor: fields.themeColor,
              targetUrl: fields.targetUrl,
              htmlContent: fields.htmlContent,
              orientation: fields.orientation,
              fullscreen: parseBool(fields.fullscreen),
              enableZoom: parseBool(fields.enableZoom),
              enableCamera: parseBool(fields.enableCamera),
              enableMic: parseBool(fields.enableMic),
              enableLocation: parseBool(fields.enableLocation),
              geminiApiKey: fields.geminiApiKey,
              zipPath: files.zipFile ? files.zipFile.path : null,
              iconPath: files.iconFile ? files.iconFile.path : null,
            },
            (p) => {
              job.progress = p;
              job.logs.push(p);
              emitJobEvent(job, 'progress', p);
            }
          );

          const publicResult = {
            ...result,
            downloadUrl: `/api/download/${encodeURIComponent(result.fileName)}`,
          };
          delete publicResult.filePath;

          addHistoryItem(result);
          job.status = 'completed';
          job.result = publicResult;
          emitJobEvent(job, 'complete', publicResult);
        } catch (err) {
          job.status = 'failed';
          job.error = err.message || 'Terjadi kesalahan saat membangun APK.';
          emitJobEvent(job, 'error', { error: job.error });
        } finally {
          cleanupUploadedFiles(files);
          for (const client of job.clients) {
            try { client.end(); } catch {}
          }
          job.clients.clear();
          setTimeout(() => jobs.delete(jobId), 15 * 60 * 1000);
        }
      })();

      return sendJson(res, 202, { jobId });
    }

    // SSE stream for job progress
    const sseMatch = /^\/api\/jobs\/([a-f0-9]+)\/events$/.exec(pathname);
    if (req.method === 'GET' && sseMatch) {
      const job = jobs.get(sseMatch[1]);
      if (!job) {
        return sendJson(res, 404, { error: 'Job kompilasi tidak ditemukan.' });
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      // Replay existing logs so fast builds aren't missed
      for (const entry of job.logs) {
        res.write(`event: progress\ndata: ${JSON.stringify(entry)}\n\n`);
      }
      if (job.status === 'completed') {
        res.write(`event: complete\ndata: ${JSON.stringify(job.result)}\n\n`);
        res.end();
        return;
      }
      if (job.status === 'failed') {
        res.write(`event: error\ndata: ${JSON.stringify({ error: job.error })}\n\n`);
        res.end();
        return;
      }
      job.clients.add(res);
      req.on('close', () => job.clients.delete(res));
      return;
    }

    // Polling fallback for job status
    const jobMatch = /^\/api\/jobs\/([a-f0-9]+)$/.exec(pathname);
    if (req.method === 'GET' && jobMatch) {
      const job = jobs.get(jobMatch[1]);
      if (!job) {
        return sendJson(res, 404, { error: 'Job tidak ditemukan.' });
      }
      return sendJson(res, 200, {
        jobId: job.jobId,
        status: job.status,
        progress: job.progress,
        logs: job.logs,
        result: job.result,
        error: job.error,
      });
    }

    // Static files
    if (req.method === 'GET') {
      return serveStatic(req, res, pathname);
    }

    sendJson(res, 405, { error: 'Method tidak didukung.' });
  } catch (err) {
    console.error('[Server Error]', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Terjadi kesalahan server internal.' });
    }
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`AI Studio APK Builder berjalan di http://0.0.0.0:${PORT}`);
});
