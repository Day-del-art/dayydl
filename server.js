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

const { ttdl, igdl } = require('btch-downloader');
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
   POST /api/resolve — proxy to btch-downloader
   ----------------------------------------------------------------------- */
app.post('/api/resolve', async (req, res) => {
  console.log('[api/resolve] 🔵 REQUEST RECEIVED:', req.method, req.path);
  console.log('[api/resolve]   Body:', JSON.stringify(req.body));
  console.log('[api/resolve]   Content-Type:', req.headers['content-type']);

  try {
    const { url } = req.body;

    if (!url || typeof url !== 'string') {
      console.log('[api/resolve] ❌ Missing or invalid URL');
      return res.status(400).json({ status: false, error: 'Missing or invalid URL.' });
    }

    const trimmed = url.trim();
    console.log('[api/resolve]   URL:', trimmed.substring(0, 80));

    const platform = detectPlatform(trimmed);
    console.log('[api/resolve]   Platform detected:', platform);

    if (!platform) {
      console.log('[api/resolve] ❌ Platform not detected');
      return res.status(400).json({ status: false, error: "That doesn't look like a TikTok or Instagram link." });
    }

    // Call the appropriate downloader
    console.log('[api/resolve] Calling', platform, 'downloader...');
    let result;
    if (platform === 'tiktok') {
      result = await ttdl(trimmed);
      console.log('[api/resolve] ttdl() returned:', typeof result, result ? Object.keys(result).join(', ') : 'null');
    } else {
      result = await igdl(trimmed);
      console.log('[api/resolve] igdl() returned:', typeof result, result ? 'has result' : 'null');
    }

    if (!result || result.status === false) {
      return res.status(502).json({
        status: false,
        error: result?.message || 'Could not resolve that link. Make sure the video is public and try again.',
      });
    }

    // Format the response for the frontend
    const response = { status: true, platform };

    if (platform === 'tiktok') {
      response.title = result.title || null;
      response.thumbnail = result.thumbnail || null;

      // Classify video URLs by quality
      const videoUrls = Array.isArray(result.video) ? result.video : [];
      const audioUrls = Array.isArray(result.audio) ? result.audio : [];

      response.media = [];
      response.audio = audioUrls.map((u) => ({ url: u, label: 'Audio (MP3)' }));

      if (videoUrls.length === 0) {
        return res.status(502).json({ status: false, error: 'No downloadable media found.' });
      }

      videoUrls.forEach((u, i) => {
        const lower = u.toLowerCase();
        let label;
        if (/hd|high/.test(lower)) label = 'HD Quality';
        else if (/nowm|no_watermark/.test(lower)) label = 'No Watermark';
        else if (/watermark|wm/.test(lower)) label = 'With Watermark';
        else if (videoUrls.length === 1) label = 'Download Video';
        else label = `Video ${i + 1}`;
        response.media.push({ url: u, label });
      });

      // Determine duration from title_audio metadata if available
      response.duration = null;
      response.author = null;
    } else {
      // Instagram
      const items = Array.isArray(result.result) ? result.result : [];

      if (items.length === 0) {
        return res.status(502).json({ status: false, error: 'No downloadable media found.' });
      }

      response.thumbnail = items[0].thumbnail || null;
      response.title = null;
      response.author = null;
      response.duration = null;
      response.media = items.map((item, i) => ({
        url: item.url,
        thumbnail: item.thumbnail,
        label: items.length > 1 ? `Media ${i + 1}` : 'Download',
      }));
      response.audio = [];
    }

    return res.json(response);
  } catch (err) {
    console.error('[api/resolve]', err);
    return res.status(502).json({
      status: false,
      error: 'The download service encountered an error. Please try again.',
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
