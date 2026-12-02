(() => {
  const thumbnailLink = 'a[href*="/watch?"], a[href*="/shorts/"]';
  const cards = new WeakMap();
  const qualityCache = new Map();
  const picker = document.createElement('section');
  picker.id = 'smart-downloader-picker';
  picker.popover = 'auto';
  picker.setAttribute('aria-labelledby', 'smart-downloader-picker-title');
  picker.innerHTML = `
    <div class="smart-downloader-picker-heading">
      <span class="smart-downloader-icon" aria-hidden="true"></span>
      <strong id="smart-downloader-picker-title">Download video</strong>
    </div>
    <p class="smart-downloader-video-title"></p>
    <label for="smart-downloader-quality">Video quality</label>
    <select id="smart-downloader-quality"></select>
    <p class="smart-downloader-quality-status" role="status"></p>
    <button type="button" class="smart-downloader-confirm">Save MP4</button>
  `;
  const qualitySelect = picker.querySelector('select');
  const qualityStatus = picker.querySelector('.smart-downloader-quality-status');
  const videoTitle = picker.querySelector('.smart-downloader-video-title');
  const saveButton = picker.querySelector('.smart-downloader-confirm');
  let selection;

  function makeButton(title) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'smart-downloader-trigger';
    control.title = title;
    control.setAttribute('aria-label', title);
    control.setAttribute('aria-controls', picker.id);
    control.setAttribute('aria-expanded', 'false');
    const icon = document.createElement('span');
    icon.className = 'smart-downloader-icon';
    icon.setAttribute('aria-hidden', 'true');
    control.append(icon);
    return control;
  }

  const button = makeButton('Download this video');
  button.id = 'smart-downloader-button';
  button.append('Download');

  const notice = document.createElement('div');
  notice.id = 'smart-downloader-notice';
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  const noticeLabel = document.createElement('span');
  const noticePercent = document.createElement('span');
  noticePercent.setAttribute('aria-hidden', 'true');
  notice.append(noticeLabel, noticePercent);
  let noticeTimer;
  let requestId;

  function showNotice(message, { percent = null, dismiss = false } = {}) {
    if (!notice.isConnected) document.body.append(notice);
    if (noticeLabel.textContent !== message) noticeLabel.textContent = message;
    noticePercent.textContent = Number.isFinite(percent) ? ` ${Math.floor(percent)}%` : '';
    notice.hidden = false;
    clearTimeout(noticeTimer);
    if (dismiss) noticeTimer = setTimeout(() => { notice.hidden = true; }, 8000);
  }

  chrome.storage.onChanged.addListener(({ download }, area) => {
    const job = download?.newValue;
    if (area !== 'local' || !requestId || job?.requestId !== requestId) return;

    switch (job.state) {
      case 'starting': showNotice('Preparing download…'); break;
      case 'downloading': showNotice('Downloading…', { percent: job.percent }); break;
      case 'processing': showNotice('Preparing MP4…'); break;
      case 'complete':
        requestId = null;
        showNotice('MP4 saved in Downloads → Smart Downloader.', { dismiss: true });
        break;
      case 'error':
        requestId = null;
        showNotice('Download failed. Open Smart Downloader in the toolbar for details.', { dismiss: true });
        break;
    }
  });

  function positionPicker() {
    if (!selection || !picker.matches(':popover-open')) return;
    const rect = selection.control.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.right - picker.offsetWidth, innerWidth - picker.offsetWidth - 12));
    const below = rect.bottom + 8;
    const top = below + picker.offsetHeight <= innerHeight - 12 ? below : rect.top - picker.offsetHeight - 8;
    picker.style.left = `${left}px`;
    picker.style.top = `${Math.max(12, top)}px`;
  }

  picker.addEventListener('toggle', (event) => {
    if (event.newState === 'closed' && selection) selection.control.setAttribute('aria-expanded', 'false');
  });
  window.addEventListener('resize', positionPicker);
  window.addEventListener('scroll', positionPicker, { capture: true, passive: true });

  function showQualities(result) {
    if (result.title) {
      selection.title = result.title;
      videoTitle.textContent = result.title;
    }
    for (const quality of result.qualities || []) {
      const label = { 720: ' · HD', 1080: ' · Full HD', 1440: ' · QHD', 2160: ' · 4K', 4320: ' · 8K' }[quality] || '';
      qualitySelect.add(new Option(`${quality}p${label}`, String(quality)));
    }
    qualityStatus.textContent = result.error || (result.qualities?.length ? '' : 'No individual qualities found.');
    positionPicker();
  }

  async function openPicker(control, videoUrl, title) {
    if (!picker.isConnected) document.body.append(picker);
    if (selection?.control === control && picker.matches(':popover-open')) {
      picker.hidePopover();
      return;
    }
    selection?.control.setAttribute('aria-expanded', 'false');
    const current = { control, videoUrl, title };
    selection = current;
    videoTitle.textContent = title;
    qualitySelect.replaceChildren(new Option('Best available (default)', 'best'));
    qualityStatus.textContent = 'Checking available qualities…';
    if (!picker.matches(':popover-open')) picker.showPopover();
    control.setAttribute('aria-expanded', 'true');
    positionPicker();
    qualitySelect.focus({ preventScroll: true });

    const cached = qualityCache.get(videoUrl);
    const result = cached || await chrome.runtime.sendMessage({ type: 'video-qualities', videoUrl })
      .catch(() => ({ error: 'Could not load quality options.' }));
    if (!cached && result?.qualities?.length) {
      if (qualityCache.size >= 30) qualityCache.delete(qualityCache.keys().next().value);
      qualityCache.set(videoUrl, result);
    }
    if (selection === current) showQualities(result || { error: 'Could not load quality options.' });
  }

  button.addEventListener('click', (event) => {
    if (!event.isTrusted) return;
    const title = document.title.replace(/^\(\d+\)\s+|\s*-\s*YouTube$/g, '');
    openPicker(button, location.href, title);
  });

  saveButton.addEventListener('click', async (event) => {
    if (!event.isTrusted || !selection) return;
    const { title, videoUrl } = selection;
    const quality = qualitySelect.value === 'best' ? 'best' : Number(qualitySelect.value);
    picker.hidePopover();
    if (requestId) return;
    requestId = crypto.randomUUID();
    showNotice('Starting download…');
    try {
      const result = await chrome.runtime.sendMessage({ type: 'save-video', title, videoUrl, quality, requestId });
      if (!result?.ok) {
        requestId = null;
        showNotice(result?.error || 'Chrome could not start the download. Try again.', { dismiss: true });
      }
    } catch {
      requestId = null;
      showNotice('Refresh YouTube and try again.', { dismiss: true });
    }
  });

  function addThumbnail(anchor) {
    const host = anchor.parentElement;
    if (!host || !anchor.querySelector('img, yt-image, ytd-moving-thumbnail-renderer')) return;
    const existing = cards.get(host);
    if (existing) {
      existing.anchor = anchor;
      return;
    }

    const trigger = makeButton('Download video from thumbnail');
    trigger.classList.add('smart-downloader-thumbnail');
    if (getComputedStyle(host).position === 'static') host.classList.add('smart-downloader-thumbnail-host');
    const entry = { anchor };
    cards.set(host, entry);
    trigger.addEventListener('click', (event) => {
      if (!event.isTrusted) return;
      event.stopPropagation();
      if (!entry.anchor.isConnected) return;
      const url = new URL(entry.anchor.href);
      const id = url.pathname === '/watch' ? url.searchParams.get('v') : /^\/shorts\/([\w-]{11})\/?$/.exec(url.pathname)?.[1];
      if (url.origin !== location.origin || !id || !/^[\w-]{11}$/.test(id)) return;
      const card = host.closest('ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, yt-lockup-view-model, yt-shorts-lockup-view-model');
      const title = card?.querySelector('#video-title, a[title], .yt-lockup-metadata-view-model__title')?.textContent?.trim();
      openPicker(trigger, `${url.origin}/watch?v=${id}`, title || 'YouTube video');
    });
    host.append(trigger);
  }

  function mount() {
    const shorts = /^\/shorts\/[\w-]{11}\/?$/.test(location.pathname);
    const watch = location.pathname === '/watch' && /^[\w-]{11}$/.test(new URL(location.href).searchParams.get('v') ?? '');
    if ((!watch && !shorts) || !document.body) {
      button.remove();
      return;
    }

    const actions = watch && document.querySelector('ytd-watch-metadata #top-level-buttons-computed');
    const target = actions || document.body;
    button.classList.toggle('smart-downloader-floating', !actions);
    if (button.parentElement !== target) target.prepend(button);
  }

  let frame;
  const thumbnailRoots = new Set();
  function scheduleMount() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      mount();
      for (const root of thumbnailRoots) {
        if (!root.isConnected) continue;
        const anchor = root.closest?.(thumbnailLink);
        if (anchor) addThumbnail(anchor);
        root.querySelectorAll(thumbnailLink).forEach(addThumbnail);
      }
      thumbnailRoots.clear();
    });
  }

  new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.addedNodes) if (node.nodeType === Node.ELEMENT_NODE) thumbnailRoots.add(node);
    }
    scheduleMount();
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('yt-navigate-finish', () => {
    if (picker.matches(':popover-open')) picker.hidePopover();
    thumbnailRoots.add(document.body);
    scheduleMount();
  });
  window.addEventListener('popstate', scheduleMount);
  thumbnailRoots.add(document.documentElement);
  scheduleMount();
})();
