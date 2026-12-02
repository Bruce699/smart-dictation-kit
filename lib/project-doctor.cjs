const redirectStatuses = new Set([301, 302, 303, 307, 308]);

function attributes(tag) {
  const values = new Map();
  for (const match of tag.matchAll(/\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+))/g)) {
    values.set(match[1].toLowerCase(), (match[2] ?? match[3] ?? match[4]).replaceAll('&amp;', '&'));
  }
  return values;
}

function pageAssets(html, page) {
  const markup = html.replace(/<!--[\s\S]*?-->|(<script\b(?:"[^"]*"|'[^']*'|[^'">])*?>)[\s\S]*?<\/script\s*>/gi,
    (_, opening) => opening ?? '');
  const baseHref = attributes(markup.match(/<base\b[^>]*>/i)?.[0] ?? '').get('href');
  const base = URL.canParse(baseHref || '', page) ? new URL(baseHref || '', page) : page;
  const matches = [];
  for (const tag of markup.matchAll(/<(script|link)\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi)) {
    const attrs = attributes(tag[0]);
    const rel = (attrs.get('rel') || '').toLowerCase().split(/\s+/);
    const as = (attrs.get('as') || '').toLowerCase();
    if (tag[1].toLowerCase() === 'script') {
      const type = (attrs.get('type') || '').toLowerCase().trim();
      if (!type || type === 'module' || /(?:java|ecma)script/.test(type)) matches.push(attrs.get('src'));
    } else if (rel.includes('stylesheet') || rel.includes('modulepreload') ||
        (rel.includes('preload') && ['script','style'].includes(as))) {
      matches.push(attrs.get('href'));
    }
  }
  return matches.filter(value => value && URL.canParse(value, base))
    .map(value => new URL(value, base)).filter(url => url.origin === page.origin && !url.username && !url.password);
}

async function readResource(url, {timeoutMs, html = false}) {
  const origin = url.origin;
  const signal = AbortSignal.timeout(timeoutMs);
  let response, bytes = 0;
  try {
    for (let redirects = 0; ; redirects++) {
      response = await fetch(url, {redirect:'manual', signal});
      if (!redirectStatuses.has(response.status)) break;
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location || redirects === 4) throw Error('redirect did not resolve');
      url = new URL(location, url);
      if (url.origin !== origin || url.username || url.password) throw Error('redirect leaves the project origin');
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw Error(`HTTP ${response.status}`);
    }
    const chunks = [];
    if (response.body) for await (const chunk of response.body) {
      bytes += chunk.byteLength;
      if (html && bytes > 2 * 1024 * 1024) throw Error('HTML exceeds the 2 MB diagnostic limit');
      if (html) chunks.push(chunk);
    }
    if (!bytes) throw Error(`HTTP ${response.status}, empty response body`);
    return {url, bytes, html:html ? Buffer.concat(chunks).toString('utf8') : undefined};
  } catch (error) {
    if (!signal.aborted) throw error;
    const stage = !response ? 'before HTTP headers' : bytes ? `after ${bytes} body bytes` : `after HTTP ${response.status} headers, before any body bytes`;
    throw Error(`timed out ${stage}`, {cause:error});
  }
}

async function inspectProject(url, {extraPaths = [], timeoutMs = 3000} = {}) {
  const page = await readResource(new URL(url), {timeoutMs, html:true});
  const extras = extraPaths.map(value => {
    const asset = new URL(value, page.url);
    if (asset.origin !== page.url.origin || asset.username || asset.password) throw Error('Extra assets must be on the project origin');
    return asset;
  });
  const assets = new Map();
  for (const asset of [...extras, ...pageAssets(page.html, page.url)]) {
    asset.hash = '';
    assets.set(asset.href, asset);
  }
  const tested = [...assets.values()].slice(0, 12);
  const results = await Promise.all(tested.map(async asset => {
    try { return {path:asset.pathname, bytes:(await readResource(asset, {timeoutMs})).bytes}; }
    catch (error) { return {path:asset.pathname, error:error.message}; }
  }));
  return {page:{path:page.url.pathname, bytes:page.bytes}, assets:results, skipped:assets.size - tested.length};
}

module.exports = {inspectProject};
