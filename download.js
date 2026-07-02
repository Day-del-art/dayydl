/* ==========================================================================
   DAYYDL — Download integration (v2)
   Calls the same-origin backend proxy at /api/resolve and renders
   results inline. All download links go through /download/* so users
   always see dayydl.zone.id URLs.
   ========================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------
     SVG icons — monochrome, clean, inline
  ------------------------------------------------------------------ */
  const ICONS = {
    tiktok: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/></svg>`,

    instagram: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>`,

    link: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,

    download: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,

    auto: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`,

    sun: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`,

    moon: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,

    // Music note for audio
    music: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,

    // HD badge
    hd: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5 12 2"/><line x1="12" y1="22" x2="12" y2="15.5"/><polyline points="22 8.5 12 15.5 2 8.5"/></svg>`,
  };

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

  if (!form) return;

  /* ------------------------------------------------------------------
     Platform detection
  ------------------------------------------------------------------ */
  function detectPlatform(raw) {
    const v = raw.trim().toLowerCase();
    if (!v) return null;
    if (/tiktok\.com|vt\.tiktok|vm\.tiktok/.test(v)) return 'tiktok';
    if (/instagram\.com|instagr\.am/.test(v)) return 'instagram';
    return null;
  }

  /* Update the platform icon as user types */
  input.addEventListener('input', () => {
    const p = detectPlatform(input.value);
    if (p === 'tiktok') {
      platformIcon.innerHTML = ICONS.tiktok;
    } else if (p === 'instagram') {
      platformIcon.innerHTML = ICONS.instagram;
    } else {
      platformIcon.innerHTML = ICONS.link;
    }
  });

  /* ------------------------------------------------------------------
     Quality label helper — classify media based on URL patterns
  ------------------------------------------------------------------ */
  function qualityLabel(url, index, total) {
    const u = url.toLowerCase();
    if (/hd|high|1080|2160|4k/.test(u)) return 'HD Quality';
    if (/nowm|no_watermark/.test(u)) return 'No Watermark';
    if (/watermark|wm/.test(u)) return 'With Watermark';
    if (/sd|low/.test(u)) return 'SD Quality';
    if (total > 1) return `Video ${index + 1}`;
    return 'Download';
  }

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

    // Video/media buttons
    media.forEach((item, i) => {
      const label = item.label || qualityLabel(item.url, i, media.length);
      const a = document.createElement('a');
      a.href = proxyUrl(item.url);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = 'btn btn--primary result-card__btn';

      // Prepend icon
      const iconSpan = document.createElement('span');
      iconSpan.innerHTML = ICONS.download;
      iconSpan.style.display = 'inline-flex';
      iconSpan.style.alignItems = 'center';
      a.prepend(iconSpan);

      const textSpan = document.createElement('span');
      textSpan.textContent = label;
      a.appendChild(textSpan);

      resultActions.appendChild(a);
    });

    // Audio buttons
    audio.forEach((item) => {
      const a = document.createElement('a');
      a.href = proxyUrl(item.url);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = 'btn btn--primary result-card__btn';

      const iconSpan = document.createElement('span');
      iconSpan.innerHTML = ICONS.music;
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

    const platform = detectPlatform(link);
    if (!platform) {
      showAlert("That doesn't look like a TikTok or Instagram link yet.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: link }),
      });

      const data = await res.json();

      if (!data.status) {
        showAlert(data.error || 'Could not resolve that link. Please try again.');
        return;
      }

      renderResult(data);
    } catch (err) {
      showAlert('Something went wrong reaching the download service. Please try again.');
      console.error('[download]', err);
    } finally {
      setLoading(false);
    }
  });

})();
