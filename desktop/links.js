// Which URLs stay in the board window and which leave for the browser or mail app. Pure.
export function isBoardUrl(url, port = 4317) {
  let u;
  try { u = new URL(url); } catch { return false; }
  return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
    && u.port === String(port);
}

// Only http, https and mailto may go out.
export function isExternalUrl(url) {
  try { return ['http:', 'https:', 'mailto:'].includes(new URL(url).protocol); } catch { return false; }
}
