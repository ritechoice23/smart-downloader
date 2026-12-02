export function videoIdFromUrl(value) {
  const url = URL.parse(value);
  if (url?.origin !== 'https://www.youtube.com') return null;

  const id = url.pathname === '/watch'
    ? url.searchParams.get('v')
    : /^\/shorts\/([^/]+)\/?$/.exec(url.pathname)?.[1];

  return typeof id === 'string' && /^[\w-]{11}$/.test(id) ? id : null;
}
