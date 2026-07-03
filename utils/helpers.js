/* ==========================================================================
   DAYYDL — Helper functions
   ========================================================================== */

/**
 * Detects the social media platform from a given URL.
 * @param {string} rawUrl - The raw URL string.
 * @returns {string|null} - 'tiktok', 'instagram', or null if neither is detected.
 */
function detectPlatform(rawUrl) {
  const v = rawUrl.trim().toLowerCase();
  if (!v) return null;
  if (/tiktok\.com|vt\.tiktok|vm\.tiktok/.test(v)) return 'tiktok';
  if (/instagram\.com|instagr\.am/.test(v)) return 'instagram';
  return null;
}

// Server-side (Node.js) — only runs when loaded via require()
if (typeof module !== 'undefined' && module.exports) {
  const path = require('path');
  const { MIME_TYPES } = require('./constants');

  /**
   * Sets standard headers for static file responses.
   * @param {object} res - Express response object.
   * @param {string} filePath - Absolute path to the file being served.
   */
  function setStaticHeaders(res, filePath) {
    const ext = path.extname(filePath);
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', ext === '.html' ? 'no-cache' : 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
  }

  module.exports = { setStaticHeaders, detectPlatform };
}

// Frontend (browser) — only runs when loaded via <script> tag
if (typeof window !== 'undefined') {
  window.DAYYDL_UTILS = {
    detectPlatform,
  };
}
