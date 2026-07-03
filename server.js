/* ==========================================================================
   DAYYDL — Backend server
   Serves static files with clean URLs, proxies download APIs via
   btch-downloader, and streams remote media through /download/*
   so users always see dayydl.zone.id URLs.
   ========================================================================== */

const express = require('express');
const path    = require('path');
const fs      = require('fs');
const http    = require('http');
const https   = require('https');

const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const { setStaticHeaders, detectPlatform } = require('./utils/helpers');

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, 'public');

const app = express();

/* -----------------------------------------------------------------------
   Trust proxy — we may sit behind nginx / Cloudflare
   ----------------------------------------------------------------------- */
app.set('trust proxy', 1);

/* -----------------------------------------------------------------------
   Body parsing
   ----------------------------------------------------------------------- */
app.use(express.json({ limit: '50kb' }));

/* -----------------------------------------------------------------------
   Custom clean-URL handler for HTML files
   ----------------------------------------------------------------------- */
function cleanUrlHandler(req, res, next) {
  let urlPath = req.path.replace(/\/+$/, '') || '/';

    // Root → index.html
    if (urlPath === '/') {
      return sendFile('index.html', res);
    }

    // Skip URLs that start with /utils (our internal helpers)
    if (urlPath.startsWith('/utils/')) {
      return next();
    }

  // Skip URLs that already have an extension
  const ext = path.extname(urlPath);
  if (ext) {
    return next();
  }

  // Skip API routes
  if (urlPath.startsWith('/api/') || urlPath.startsWith('/download/') || urlPath.startsWith('/public/')) {
    return next();
  }

  // Try .html extension (clean URL like /contact)
  const htmlPath = urlPath.slice(1) + '.html';
  const fullPath = path.join(ROOT, htmlPath);

  // Ensure the path is within the public root to prevent directory traversal
  if (!fullPath.startsWith(ROOT + path.sep)) { // Added path.sep for stricter check
    return next();
  }

  fs.access(fullPath, fs.constants.F_OK, (err) => {
    if (err) return next();
    sendFile(htmlPath, res);
  });
}

function sendFile(relativePath, res) {
  const filePath = path.join(ROOT, relativePath);

  // Ensure the file path is within the public root to prevent directory traversal
  if (!filePath.startsWith(ROOT + path.sep)) { // Added path.sep for stricter check
    return res.status(403).send('Forbidden');
  }

  res.sendFile(filePath, {
    headers: setStaticHeaders(res, filePath),
  });

  // Note: setStaticHeaders already sets necessary headers including Content-Type and Cache-Control
  // The `headers` option in res.sendFile is for initial headers before the file is streamed.
  // To ensure headers are set correctly for streaming, we rely on setStaticHeaders setting them directly on the response object. (line 90)
}

app.use(cleanUrlHandler);

/* -----------------------------------------------------------------------
   Serve project-level /utils for frontend scripts
   (helpers.js and icons.js are at the project root, not inside public/)
   ----------------------------------------------------------------------- */
app.use('/utils', express.static(path.join(__dirname, 'utils'), {
  setHeaders: setStaticHeaders,
}));

/* -----------------------------------------------------------------------
   Serve /public/* for OG images and assets referenced by social media
   (og-image.png, etc. — these live in ROOT but are referenced with /public/ prefix)
   ----------------------------------------------------------------------- */
app.use('/public', express.static(ROOT, {
  setHeaders: setStaticHeaders,
}));

/* -----------------------------------------------------------------------
   Static files (CSS, JS, images, etc.)
   ----------------------------------------------------------------------- */
app.use(express.static(ROOT, {
  setHeaders: setStaticHeaders,
}));

/* -----------------------------------------------------------------------
   HTTP GET helper — follows redirects, returns { statusCode, body }.
   ----------------------------------------------------------------------- */
function httpGet(url, { timeout = 15000, headers = {}, _maxRedirects = 5 } = {}) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    const req = mod.get(url, { timeout, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', ...headers } }, (res) => {
      // Follow redirects (3xx) with limit
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        if (_maxRedirects <= 0) return reject(new Error('Too many redirects'));
        const redirectUrl = res.headers.location.startsWith('http')
          ? res.headers.location
          : new URL(res.headers.location, url).href;
        return httpGet(redirectUrl, { timeout, headers, _maxRedirects: _maxRedirects - 1 }).then(resolve).catch(reject);
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ statusCode: res.statusCode, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out')); });
  });
}

/* -----------------------------------------------------------------------
   TikWM — TikTok downloader API (free, no auth required)
   ----------------------------------------------------------------------- */
async function resolveTikTokViaTikWM(videoUrl) {
  console.log('[tikwm] Resolving:', videoUrl.substring(0, 80));
  const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(videoUrl)}&hd=1`;

  const { statusCode, body } = await httpGet(apiUrl, {
    timeout: 20000,
    headers: { Referer: 'https://www.tikwm.com/', Origin: 'https://www.tikwm.com' },
  });

  console.log('[tikwm] HTTP', statusCode, '— body length:', body.length);

  if (statusCode !== 200) {
    throw new Error(`TikWM API returned HTTP ${statusCode}`);
  }

  const json = JSON.parse(body);
  console.log('[tikwm] Response code:', json.code, 'msg:', json.msg);

  if (json.code !== 0 || !json.data) {
    throw new Error(json.msg || 'TikWM could not resolve this video.');
  }

  const d = json.data;
  const media = [];

  // HD video (no watermark)
  if (d.hdplay) {
    media.push({ url: d.hdplay.startsWith('http') ? d.hdplay : `https://www.tikwm.com${d.hdplay}`, label: 'HD Quality' });
  }
  // Standard video (no watermark)
  if (d.play) {
    media.push({ url: d.play.startsWith('http') ? d.play : `https://www.tikwm.com${d.play}`, label: 'No Watermark' });
  }
  // Watermarked version
  if (d.wmplay) {
    media.push({ url: d.wmplay.startsWith('http') ? d.wmplay : `https://www.tikwm.com${d.wmplay}`, label: 'With Watermark' });
  }

  if (media.length === 0) {
    throw new Error('TikWM returned no downloadable video URLs.');
  }

  const audio = [];
  if (d.music) {
    audio.push({ url: d.music.startsWith('http') ? d.music : `https://www.tikwm.com${d.music}`, label: 'Audio (MP3)' });
  }

  return {
    platform: 'tiktok',
    title: d.title || null,
    thumbnail: d.cover || d.origin_cover || null,
    media,
    audio,
  };
}

/* -----------------------------------------------------------------------
   yt-dlp — fallback downloader (supports TikTok + Instagram)
   ----------------------------------------------------------------------- */
async function resolveViaYtDlp(videoUrl, platform) {
  console.log('[yt-dlp] Resolving:', videoUrl.substring(0, 80));

  let stdout;
  try {
    const result = await execFileAsync('yt-dlp', [
      '--dump-json',
      '--no-download',
      '--no-warnings',
      '--no-playlist',
      videoUrl,
    ], { timeout: 45000, maxBuffer: 5 * 1024 * 1024 });
    stdout = result.stdout;
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error('yt-dlp is not installed on the server.');
    }
    throw err;
  }

  const info = JSON.parse(stdout);
  console.log('[yt-dlp] Got info:', info.title?.substring(0, 60) || '(no title)');

  const media = [];

  // For Instagram: multiple formats (Reels may have multiple items)
  if (platform === 'instagram' && Array.isArray(info.requested_formats) && info.requested_formats.length > 0) {
    for (const fmt of info.requested_formats) {
      if (fmt.url && fmt.vcodec !== 'none') {
        media.push({ url: fmt.url, label: fmt.format_note || 'Download' });
      }
    }
  }

  // Single best video URL
  if (media.length === 0 && info.url) {
    media.push({ url: info.url, label: 'Download Video' });
  }

  // Try formats array as fallback
  if (media.length === 0 && Array.isArray(info.formats)) {
    const videoFormats = info.formats
      .filter(f => f.url && f.vcodec && f.vcodec !== 'none')
      .sort((a, b) => (b.height || 0) - (a.height || 0));
    for (const fmt of videoFormats.slice(0, 3)) {
      const label = fmt.height ? `${fmt.height}p` : (fmt.format_note || 'Video');
      if (!media.find(m => m.url === fmt.url)) {
        media.push({ url: fmt.url, label });
      }
    }
  }

  if (media.length === 0) {
    throw new Error('yt-dlp could not extract a downloadable video URL.');
  }

  const audio = [];
  if (info.url && info.acodec && info.acodec !== 'none' && info.vcodec === 'none') {
    audio.push({ url: info.url, label: 'Audio (MP3)' });
  }

  return {
    platform,
    title: info.title || info.fulltitle || null,
    thumbnail: info.thumbnail || null,
    media,
    audio,
  };
}

/* -----------------------------------------------------------------------
   POST /api/resolve — resolve TikTok / Instagram video URLs

   Strategy:
   1. TikTok → try TikWM API first, fall back to yt-dlp
   2. Instagram → try yt-dlp first (public reels), fall back to error
   ----------------------------------------------------------------------- */
app.post('/api/resolve', async (req, res) => {
  console.log('[api/resolve] 🔵 REQUEST RECEIVED:', req.method, req.path);
  console.log('[api/resolve]   Body:', JSON.stringify(req.body));

  try {
    const { url } = req.body;

    if (!url || typeof url !== 'string') {
      console.log('[api/resolve] ❌ Missing or invalid URL');
      return res.status(400).json({ status: false, error: 'Missing URL. Please paste a TikTok or Instagram link.' });
    }

    const trimmed = url.trim();
    console.log('[api/resolve]   URL:', trimmed.substring(0, 80));

    const platform = detectPlatform(trimmed);
    console.log('[api/resolve]   Platform detected:', platform);

    if (!platform) {
      console.log('[api/resolve] ❌ Platform not detected');
      return res.status(400).json({ status: false, error: "That doesn't look like a valid TikTok or Instagram link. Please check the URL and try again." });
    }

    /* --- TikTok: TikWM → yt-dlp --- */
    if (platform === 'tiktok') {
      // Attempt 1: TikWM API (fast, free, no auth)
      try {
        const result = await resolveTikTokViaTikWM(trimmed);
        console.log('[api/resolve] ✅ TikWM success —', result.media.length, 'media items');
        return res.json(result);
      } catch (tikwmErr) {
        console.warn('[api/resolve] ⚠️ TikWM failed:', tikwmErr.message, '— trying yt-dlp fallback');
      }

      // Attempt 2: yt-dlp fallback
      try {
        const result = await resolveViaYtDlp(trimmed, 'tiktok');
        console.log('[api/resolve] ✅ yt-dlp (tiktok) success —', result.media.length, 'media items');
        return res.json(result);
      } catch (ytdlpErr) {
        console.error('[api/resolve] ❌ yt-dlp (tiktok) also failed:', ytdlpErr.message);
        return res.status(502).json({
          status: false,
          error: 'Could not resolve this TikTok video. The video may be private, deleted, or region-restricted. Please try a different video.',
        });
      }
    }

    /* --- Instagram: yt-dlp only (Instagram APIs are heavily locked down) --- */
    if (platform === 'instagram') {
      try {
        const result = await resolveViaYtDlp(trimmed, 'instagram');
        console.log('[api/resolve] ✅ yt-dlp (instagram) success —', result.media.length, 'media items');
        return res.json(result);
      } catch (ytdlpErr) {
        console.error('[api/resolve] ❌ yt-dlp (instagram) failed:', ytdlpErr.message);
        return res.status(502).json({
          status: false,
          error: 'Could not download this Instagram video. Instagram may require authentication or the post may be private/deleted. Please try a different video or check that the link is correct.',
        });
      }
    }
  } catch (err) {
    console.error('[api/resolve] 💥 Unexpected error:', err);
    return res.status(502).json({
      status: false,
      error: 'Something went wrong on our end. Please try again in a moment.',
    });
  }
});

/* -----------------------------------------------------------------------
   GET /download/* — stream remote media through our backend
   Users always see dayydl.zone.id/download/xxxx URLs.
   ----------------------------------------------------------------------- */
app.get('/download/:path', (req, res) => {
  // The URL to stream is passed as a base64-encoded query param
  const encoded = req.query.url;

  if (!encoded) {
    return res.status(400).send('Missing download URL parameter.');
  }

  let targetUrl;
  try {
    targetUrl = Buffer.from(encoded, 'base64').toString('utf-8');
  } catch {
    return res.status(400).send('Invalid URL encoding.');
  }

  if (!/^https?:\/\//i.test(targetUrl)) {
    return res.status(400).send('Invalid download URL.');
  }

  // Determine the filename from the URL or content
  const urlObj = new URL(targetUrl);
  const filename = path.basename(urlObj.pathname) || 'download.mp4';

  // Stream the remote file — uses http/https based on protocol
  const client = targetUrl.startsWith('https') ? https : http;

  // Forward the range header if present (for resume support)
  const options = { headers: {} };
  if (req.headers.range) {
    options.headers.range = req.headers.range;
  }

  client.get(targetUrl, options, (remoteRes) => {
    // Forward status and headers
    const statusCode = remoteRes.statusCode;

    // Set content-disposition for download
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    // Forward Content-Type, Content-Length, and Content-Range
    if (remoteRes.headers['content-type']) {
      res.setHeader('Content-Type', remoteRes.headers['content-type']);
    }
    if (remoteRes.headers['content-length']) {
      res.setHeader('Content-Length', remoteRes.headers['content-length']);
    }
    if (remoteRes.headers['content-range']) {
      res.setHeader('Content-Range', remoteRes.headers['content-range']);
    }
    if (remoteRes.headers['accept-ranges']) {
      res.setHeader('Accept-Ranges', remoteRes.headers['accept-ranges']);
    }

    res.writeHead(statusCode);

    // Pipe the remote data through — no buffering in RAM
    remoteRes.pipe(res);

    remoteRes.on('error', (err) => {
      console.error('[download/stream]', err);
      if (!res.headersSent) {
        res.status(502).send('Stream error.');
      }
      res.end();
    });
  }).on('error', (err) => {
    console.error('[download/fetch]', err);
    res.status(502).send('Failed to fetch remote media.');
  });
});

/* -----------------------------------------------------------------------
   404 fallback — serve custom 404.html
   ----------------------------------------------------------------------- */
app.use((req, res) => {
  const notFoundPath = path.join(ROOT, '404.html');
  res.status(404).sendFile(notFoundPath, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

/* -----------------------------------------------------------------------
   Start
   ----------------------------------------------------------------------- */
const server = app.listen(PORT, () => {
  console.log(`DAYYDL server listening on http://0.0.0.0:${PORT}`);
});

/* Graceful shutdown — close all connections on SIGTERM / SIGINT */
function gracefulShutdown(signal) {
  console.log(`\n[server] Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    console.log('[server] All connections closed.');
    process.exit(0);
  });
  // Force close after 8 seconds
  setTimeout(() => {
    console.error('[server] Forced shutdown after timeout.');
    process.exit(1);
  }, 8000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
