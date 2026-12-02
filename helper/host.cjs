const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { mkdir, stat } = require('node:fs/promises');
const { resolve, dirname } = require('node:path');
const { createInterface } = require('node:readline');
const { availableResolutions, formatSelector } = require('./formats.cjs');

const [downloader, ffmpeg, downloadDirectory] = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let child;
let connected = true;

function send(event) {
  if (!connected) return;
  const body = Buffer.from(JSON.stringify(event));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  process.stdout.write(Buffer.concat([header, body]));
}

function disconnect() {
  connected = false;
  child?.kill();
}

function startDownloader(id, args) {
  child = spawn(downloader, [
    '--ignore-config', '--no-plugin-dirs', '--no-playlist', '--socket-timeout', '15',
    '--match-filters', '!is_live & !is_upcoming', '--no-colors',
    '--no-js-runtimes', '--js-runtimes', `node:${process.execPath}`,
    ...args, '--', `https://www.youtube.com/watch?v=${id}`,
  ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  return child;
}

async function getQualities(id) {
  const lookup = startDownloader(id, ['--dump-single-json', '--skip-download']);
  let json = '';
  let error = '';
  lookup.stdout.setEncoding('utf8').on('data', (chunk) => { json += chunk; });
  createInterface({ input: lookup.stderr }).on('line', (line) => {
    if (line.startsWith('ERROR:')) error = line.slice(0, 350);
  });
  const [code] = await once(lookup, 'close');
  child = null;
  if (!connected) return;
  if (code !== 0) throw new Error(error || 'Could not load available qualities.');
  const source = JSON.parse(json || '{}');
  send({ qualities: availableResolutions(source.formats || []), title: source.title?.slice(0, 180) });
}

async function download(id, quality) {
  const format = formatSelector(quality);
  const output = resolve(downloadDirectory);
  await mkdir(output, { recursive: true });
  if (!connected) return;

  startDownloader(id, [
    '--no-overwrites', '--windows-filenames', '--retries', '3', '--fragment-retries', '3',
    '--concurrent-fragments', '8', '--abort-on-unavailable-fragments', '--ffmpeg-location', dirname(ffmpeg),
    '--newline', '--progress', '--progress-delta', '0.5',
    '--progress-template', 'download:SMART_PROGRESS %(progress._percent_str)s',
    '--progress-template', 'postprocess:SMART_PROCESSING',
    '--print', 'after_move:SMART_FILE %(filepath)j',
    '--format', format, '--format-sort', 'res,fps,vcodec:h264,acodec:aac',
    '--merge-output-format', 'mp4', '--remux-video', 'mp4', '--paths', output,
    '--output', `%(title).120s [%(id)s] [${quality === 'best' ? '%(resolution)s' : `${quality}p`}].%(ext)s`,
  ]);

  let file;
  let error;
  let processing = false;
  function onLine(line) {
    if (line.startsWith('SMART_PROGRESS ')) {
      processing = false;
      const progress = /^\s*(\d+(?:\.\d+)?)%/.exec(line.slice('SMART_PROGRESS '.length));
      if (progress) send({ state: 'downloading', percent: Math.min(100, Number(progress[1])), detail: '' });
    } else if (line === 'SMART_PROCESSING' && !processing) {
      processing = true;
      send({ state: 'processing', percent: null, detail: '' });
    } else if (line.startsWith('SMART_FILE ')) {
      try { file = JSON.parse(line.slice('SMART_FILE '.length)); } catch { file = null; }
    } else if (line.startsWith('ERROR:')) {
      error = line.slice(0, 350);
    }
  }

  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on('line', onLine);
  }

  const [code] = await once(child, 'close');
  child = null;
  if (!connected) return;
  if (code !== 0) throw new Error(error || 'yt-dlp could not download this video.');
  if (typeof file !== 'string') throw new Error('No MP4 was saved. Live and upcoming streams are skipped.');
  if (dirname(resolve(file)) !== output || !/\.mp4$/i.test(file) || !(await stat(file)).isFile()) {
    throw new Error('The downloader did not produce an MP4 in the expected folder.');
  }
  send({ state: 'complete', detail: file, percent: 100 });
}

async function main() {
  let buffer = Buffer.alloc(0);
  let received = false;

  try {
    for await (const chunk of process.stdin) {
      if (received) continue;
      buffer = Buffer.concat([buffer, chunk]);
      if (buffer.length < 4) continue;
      const size = buffer.readUInt32LE();
      if (size > 1024) throw new Error('Invalid download request.');
      if (buffer.length < size + 4) continue;

      const { id, type = 'download', quality = 'best' } = JSON.parse(buffer.toString('utf8', 4, size + 4));
      if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) throw new Error('Invalid YouTube video ID.');
      if (type !== 'qualities' && type !== 'download') throw new Error('Invalid download request.');
      received = true;
      buffer = null;
      (type === 'qualities' ? getQualities(id) : download(id, quality)).catch(reportError);
    }
  } catch (error) {
    reportError(error);
  } finally {
    disconnect();
  }
}

function reportError(error) {
  const detail = error.code === 'ENOENT'
    ? 'A required file is missing. Rerun install-helper.ps1 to repair the helper.'
    : String(error.message || 'Download failed.').slice(0, 350);
  send({ state: 'error', detail, percent: null });
}

process.stdout.on('error', disconnect);
process.stdin.on('error', disconnect);
main();
