const heading = document.querySelector('#heading');
const title = document.querySelector('#title');
const detail = document.querySelector('#detail');
const percent = document.querySelector('#percent');
const progress = document.querySelector('#progress');
const announcement = document.querySelector('#announcement');

const labels = {
  starting: ['Preparing download', 'Connecting to YouTube and checking available formats.'],
  downloading: ['Downloading', 'Video and audio may download separately. The bar tracks the current file.'],
  processing: ['Preparing MP4', 'Finishing the video file.'],
  complete: ['Saved to your computer', ''],
  error: ['Download failed', ''],
};

function render(download) {
  if (!download || !labels[download.state]) return;
  const [label, fallback] = labels[download.state];
  if (heading.textContent !== label) announcement.textContent = label;
  heading.textContent = label;
  heading.dataset.state = download.state;
  title.hidden = !download.title;
  title.textContent = download.title;
  detail.textContent = download.detail || fallback;

  const showBar = ['starting', 'downloading', 'processing'].includes(download.state);
  const hasPercent = showBar && Number.isFinite(download.percent);
  progress.hidden = !showBar;
  percent.textContent = hasPercent ? `${Math.floor(download.percent)}%` : '';
  if (hasPercent) progress.value = download.percent;
  else progress.removeAttribute('value');
}

const initial = chrome.storage.local.get('download').then(({ download }) => render(download));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.download) initial.then(() => render(changes.download.newValue));
});
