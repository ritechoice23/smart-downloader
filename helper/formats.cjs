function isResolution(value) {
  return Number.isInteger(value) && value > 0 && value <= 16384;
}

function availableResolutions(formats) {
  const playable = formats.filter((format) => format.has_drm !== true);
  const separateAudio = playable.some((format) => format.vcodec === 'none' && format.acodec && format.acodec !== 'none');
  const sizes = playable.filter((format) => (
    format.vcodec && format.vcodec !== 'none' && (separateAudio || (format.acodec && format.acodec !== 'none'))
  )).map(({ width, height }) => Math.min(width, height));
  return [...new Set(sizes.filter(isResolution))].sort((a, b) => b - a);
}

function formatSelector(quality) {
  if (quality === 'best') return 'bv*+ba/b';
  if (!isResolution(quality)) throw new Error('Invalid video quality.');
  // Match the shorter edge for both landscape videos and vertical Shorts.
  const exact = [`[height=${quality}][width>=${quality}]`, `[width=${quality}][height>=${quality}]`];
  const video = exact.map((filter) => `bv*${filter}`).join('/');
  const combined = exact.map((filter) => `b${filter}`).join('/');
  return `(${video})+ba/${combined}`;
}

module.exports = { availableResolutions, formatSelector };
