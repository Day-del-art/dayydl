/* ==========================================================================
   DAYYDL — Download integration (v2)
   Calls the same-origin backend proxy at /api/resolve and renders
   results inline. All download links go through /download/* so users
   always see dayydl.zone.id URLs.
   ========================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------
     DOM
  ------------------------------------------------------------------ */
  const form = document.getElementById('linkForm');
  const input = document.getElementById('linkInput');
  const platformIcon = document.getElementById('platformIcon');
  const submitBtn = document.getElementById('submitBtn');
  const alertBox = document.getElementById('alertBox');
  const resultCard = document.getElementById('resultCard');
  const resultThumb = document.getElementById('resultThumb');
  const resultTitle = document.getElementById('resultTitle');
  const resultMeta = document.getElementById('resultMeta');
  const resultActions = document.getElementById('resultActions');

  if (!form || !input || !submitBtn) {
    console.error('[download] Required DOM elements missing');
    return;
  }

  /* Update the platform icon as user types */
  input.addEventListener('input', () => {
    if (!window.DAYYDL_UTILS || !window.DAYYDL_ICONS) return;
    const p = window.DAYYDL_UTILS.detectPlatform(input.value);
    if (p === 'tiktok') {
      platformIcon.innerHTML = window.DAYYDL_ICONS.tiktok;
    } else if (p === 'instagram') {
      platformIcon.innerHTML = window.DAYYDL_ICONS.instagram;
    } else {
      platformIcon.innerHTML = window.DAYYDL_ICONS.link;
    }
  });

  /* ------------------------------------------------------------------
     Build a download URL that streams through our backend
  ------------------------------------------------------------------ */
  function proxyUrl(remoteUrl) {
    const encoded = btoa(remoteUrl);
    return `/download/${encodeURIComponent(remoteUrl.split('/').pop() || 'media')}?url=${encodeURIComponent(encoded)}`;
  }

  /* ------------------------------------------------------------------
     UI helpers
  ------------------------------------------------------------------ */
  function showAlert(message) {
    alertBox.textContent = message;
    alertBox.hidden = false;
    resultCard.hidden = true;
  }

  function clearAlert() {
    alertBox.hidden = true;
    alertBox.textContent = '';
  }

  function setLoading(isLoading) {
    submitBtn.classList.toggle('is-loading', isLoading);
    submitBtn.disabled = isLoading;
  }

  function renderResult(data) {
    clearAlert();

    const { platform, thumbnail, title, media, audio } = data;

    // Thumbnail
    if (thumbnail) {
      resultThumb.src = thumbnail;
      resultThumb.hidden = false;
    } else {
      resultThumb.hidden = true;
      resultThumb.removeAttribute('src');
    }

    // Title
    resultTitle.textContent = title || 'Your media is ready';

    // Meta line
    const metaParts = [platform === 'tiktok' ? 'TikTok' : 'Instagram'];
    if (media.length > 1) metaParts.push(`\u00B7 ${media.length} files`);
    if (audio.length) metaParts.push(`\u00B7 Audio available`);
    resultMeta.textContent = metaParts.join(' ');

    // Action buttons
    resultActions.innerHTML = '';

    media.forEach((item, i) => {
      const a = document.createElement('a');
      a.href = proxyUrl(item.url);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = 'btn btn--primary result-card__btn';

      const iconSpan = document.createElement('span');
      iconSpan.innerHTML = window.DAYYDL_ICONS.download;
      iconSpan.style.display = 'inline-flex';
      iconSpan.style.alignItems = 'center';
      a.prepend(iconSpan);

      const textSpan = document.createElement('span');
      textSpan.textContent = item.label || `Download ${i + 1}`;
      a.appendChild(textSpan);

      resultActions.appendChild(a);
    });

    audio.forEach((item) => {
      const a = document.createElement('a');
      a.href = proxyUrl(item.url);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = 'btn btn--primary result-card__btn';

      const iconSpan = document.createElement('span');
      iconSpan.innerHTML = window.DAYYDL_ICONS.music;
      iconSpan.style.display = 'inline-flex';
      iconSpan.style.alignItems = 'center';
      a.prepend(iconSpan);

      const textSpan = document.createElement('span');
      textSpan.textContent = item.label || 'Audio (MP3)';
      a.appendChild(textSpan);

      resultActions.appendChild(a);
    });

    resultCard.hidden = false;
  }

  /* ------------------------------------------------------------------
     Submit
  ------------------------------------------------------------------ */
  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (submitBtn.classList.contains('is-loading')) return;

    const link = input.value.trim();
    clearAlert();
    resultCard.hidden = true;

    if (!link) {
      showAlert('Paste a TikTok or Instagram link first.');
      return;
    }

    try {
      const platform = window.DAYYDL_UTILS?.detectPlatform(link);
      if (!platform) {
        showAlert("That doesn't look like a valid TikTok or Instagram link.");
        return;
      }

      setLoading(true);

      // 45-second timeout — yt-dlp fallback can be slow
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const res = await fetch('/api/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: link }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        // Try to parse error from JSON body
        let errorMsg = 'The download service is temporarily unavailable. Please try again.';
        try {
          const errBody = await res.json();
          if (errBody.error) errorMsg = errBody.error;
        } catch { /* non-JSON error */ }
        showAlert(errorMsg);
        return;
      }

      const data = await res.json();

      if (!data.status) {
        showAlert(data.error || 'Could not resolve that link. Please try a different video.');
        return;
      }

      renderResult(data);
    } catch (err) {
      console.error('[download] Error:', err.name, err.message);
      if (err.name === 'AbortError') {
        showAlert('Request timed out. The video might be too long or the service is busy. Please try again.');
      } else if (err.name === 'TypeError' && err.message.includes('fetch')) {
        showAlert('Cannot reach the server. Please check your connection and try again.');
      } else {
        showAlert('Something went wrong. Please try again or use a different link.');
      }
    } finally {
      setLoading(false);
    }
  });

})();
