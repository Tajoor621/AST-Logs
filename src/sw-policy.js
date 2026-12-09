// AST-Logs logo is integrated here: this policy decides which cached files can stand in for the shell.
// Classic script so the service worker can importScripts it. No exports.

function shouldStore(response) {
  return !!response && response.type === 'basic' && response.status === 200;
}

function cacheKey(url, { navigate = false, scope } = {}) {
  const parsed = new URL(url, scope || url);
  parsed.search = '';
  parsed.hash = '';
  if (navigate) return new URL('index.html', scope || parsed).href;
  return parsed.href;
}

function shellFallback(mode) {
  return mode === 'navigate';
}
