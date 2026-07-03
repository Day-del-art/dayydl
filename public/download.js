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

  if (!form) {
    console.error('[download] FORM NOT FOUND - id="linkForm" missing from HTML');
    return;
  }
  if (!input) {
    console.error('[download] INPUT NOT FOUND - id="linkInput" missing from HTML');
    return;
  }
  if (!submitBtn) {
    console.error('[download] SUBMIT BTN NOT FOUND - id="submitBtn" missing from HTML');
    return;
  }
  console.log('[download] DOM elements loaded OK');
  console.log('[download] window.DAYYDL_UTILS:', typeof window.DAYYDL_UTILS);
  console.log('[download] window.DAYYDL_ICONS:', typeof window.DAYYDL_ICONS);



  /* Update the platform icon as user types */
  input.addEventListener('input', () => {
    if (!window.DAYYDL_UTILS || !window.DAYYDL_ICONS) {
      console.warn('[download] Input event: DAYYDL_UTILS or DAYYDL_ICONS missing');
      return;
    }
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
      iconSpan.innerHTML = window.DAYYDL_ICONS.download;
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
    console.log('[download] 🔵 SUBMIT EVENT FIRED');
    e.preventDefault();
    console.log('[download] preventDefault() called');

    if (submitBtn.classList.contains('is-loading')) {
      console.log('[download] Already loading — skipping');
      return;
    }

    const link = input.value.trim();
    console.log('[download] Link value:', link ? `"${link.substring(0, 50)}..."` : '(empty)');

    clearAlert();
    resultCard.hidden = true;

    if (!link) {
      console.log('[download] ❌ Empty link — showing alert');
      showAlert('Paste a TikTok or Instagram link first.');
      return;
    }

    try {
      console.log('[download] Calling window.DAYYDL_UTILS.detectPlatform()...');
      console.log('[download]   DAYYDL_UTILS exists:', !!window.DAYYDL_UTILS);
      const platform = window.DAYYDL_UTILS.detectPlatform(link);
      console.log('[download] Platform detected:', platform);

      if (!platform) {
        console.log('[download] ❌ No platform detected — showing alert');
        showAlert("That doesn't look like a TikTok or Instagram link yet.");
        return;
      }

      console.log('[download] Setting loading state...');
      setLoading(true);
      console.log('[download] ⏳ Loading state ON');

      // 30-second timeout to prevent stuck loading state
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        console.log('[download] ⏰ Request timed out — aborting');
        controller.abort();
      }, 30000);

      console.log('[download] Sending POST to /api/resolve...');
      const res = await fetch('/api/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: link }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      console.log('[download] ✅ Response received, status:', res.status);

      const data = await res.json();
      console.log('[download] Response data:', JSON.stringify(data).substring(0, 200));

      if (!data.status) {
        console.log('[download] ❌ API returned error:', data.error);
        showAlert(data.error || 'Could not resolve that link. Please try again.');
        return;
      }

      console.log('[download] ✅ API success — rendering result');
      renderResult(data);
    } catch (err) {
      console.error('[download] 💥 CATCH BLOCK REACHED:', err.name, err.message);
      if (err.name === 'AbortError') {
        showAlert('The request timed out. Please check the link and try again.');
      } else {
        showAlert('Something went wrong reaching the download service. Please try again.');
      }
    } finally {
      console.log('[download] Finally block — clearing loading state');
      setLoading(false);
      console.log('[download] ⏳ Loading state OFF');
    }
    console.log('[download] 🔵 SUBMIT HANDLER COMPLETE');
  });

})();
