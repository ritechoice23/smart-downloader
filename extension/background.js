import { videoIdFromUrl } from './youtube.js';

const activeStates = new Set(['starting', 'downloading', 'processing']);
const nativeHost = 'com.smart_downloader.host';
let activePort;
let latest;
let pendingSave = Promise.resolve();

const ready = chrome.storage.local.get('download').then(({ download }) => {
  latest = download;
  if (activeStates.has(latest?.state)) {
    update({ state: 'error', detail: 'Chrome closed or the extension restarted. Try the download again.' });
  }
});

function update(fields) {
  latest = { ...latest, ...fields };
  const snapshot = latest;
  pendingSave = pendingSave.catch(() => {}).then(async () => {
    await chrome.storage.local.set({ download: snapshot });
    await chrome.action.setBadgeBackgroundColor({ color: snapshot.state === 'error' ? '#a53c43' : '#0b6a60' });
    const badge = snapshot.state === 'complete' ? '✓' : snapshot.state === 'error' ? '!' : '↓';
    await chrome.action.setBadgeText({ text: badge });
  });
  return pendingSave;
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'save-video' && message?.type !== 'video-qualities') return;
  // Use the selected thumbnail or current watch URL. Chrome's document URL can be stale.
  const id = videoIdFromUrl(message.videoUrl);
  if (!id || sender.origin !== 'https://www.youtube.com' || sender.frameId !== 0 || sender.tab?.windowId == null) {
    respond({ error: 'Choose a YouTube video to download.' });
    return;
  }

  if (message.type === 'video-qualities') {
    chrome.runtime.sendNativeMessage(nativeHost, { type: 'qualities', id }).then((result) => {
      respond(Array.isArray(result?.qualities) ? result : { error: 'Could not load quality options.' });
    }).catch(() => respond({ error: 'Could not load quality options.' }));
    return true;
  }

  const quality = message.quality;
  if (quality !== 'best' && !(Number.isInteger(quality) && quality > 0 && quality <= 16384)) {
    respond({ error: 'Choose a valid video quality.' });
    return;
  }
  // Reserve the slot before awaiting Chrome storage so two tabs cannot start overlapping jobs.
  if (activePort) {
    respond({ error: 'A video is downloading. Open Smart Downloader to see its progress.' });
    return;
  }
  const port = chrome.runtime.connectNative(nativeHost);
  const started = ready.then(() => update({
    requestId: message.requestId,
    state: 'starting', title: String(message.title || 'YouTube video').slice(0, 180), detail: '', percent: null,
  }));
  activePort = port;

  port.onMessage.addListener((event) => {
    if (activePort !== port) return;
    update(event);
    if (!activeStates.has(latest.state)) {
      activePort = null;
      port.disconnect();
    }
  });

  port.onDisconnect.addListener(() => {
    const reason = chrome.runtime.lastError?.message;
    if (activePort !== port) return;
    started.then(() => {
      if (activePort !== port) return;
      activePort = null;
      const detail = reason && /not found|not registered|access.*forbidden/i.test(reason)
        ? 'Run install-helper.ps1 to connect the Windows helper, then try again.'
        : 'The Windows helper stopped. Try again or rerun install-helper.ps1.';
      update({ state: 'error', detail, percent: null });
    });
  });

  started.then(() => {
    chrome.action.openPopup({ windowId: sender.tab.windowId }).catch(() => {});
    if (activePort === port) {
      try { port.postMessage({ type: 'download', id, quality }); } catch { /* The disconnect handler reports a closed host. */ }
    }
    respond({ ok: true });
  }).catch(() => {
    if (activePort === port) {
      activePort = null;
      port.disconnect();
    }
    respond({ error: 'Chrome could not start the download. Try again.' });
  });
  return true;
});
