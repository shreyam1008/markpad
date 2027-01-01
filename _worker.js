function acceptsMarkdown(request) {
  const weights = new Map();
  for (const part of (request.headers.get('Accept') || '').toLowerCase().split(',')) {
    const [type, ...params] = part.trim().split(/\s*;\s*/);
    const q = Number(params.find(p => p.startsWith('q='))?.slice(2) ?? 1);
    if (q >= 0 && q <= 1) weights.set(type, q);
  }
  const html = weights.get('text/html') ?? weights.get('text/*') ?? weights.get('*/*') ?? 0;
  return (weights.get('text/markdown') ?? 0) > html;
}

async function search(request, url, assets) {
  const headers = {
    'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex', 'Access-Control-Allow-Origin': '*', Allow: 'GET, HEAD, OPTIONS',
  };
  const send = (body, status = 200) => new Response(request.method === 'HEAD' ? null : body, { status, headers });
  if (request.method === 'OPTIONS') return send(null, 204);
  if (!['GET', 'HEAD'].includes(request.method)) return send('Use GET or HEAD.', 405);
  const queries = url.searchParams.getAll('q');
  const help = '# Documentation search\n\nUse ?q=task%20board with 2–128 characters.\n';
  if (!queries.length) return send(help);
  if (queries.length !== 1 || queries[0].length > 128 || queries[0].trim().length < 2) return send(help, 400);
  const words = queries[0].trim().toLowerCase().split(/\s+/);
  // Keep this tied to the public directory. No request headers or user text
  // are forwarded, and no URLs in the directory are fetched.
  const response = await assets.fetch(new Request(new URL('/llms.txt', url)));
  if (!response.ok) return send('Documentation unavailable.', 503);
  const matches = (await response.text()).split('\n').filter(line => {
    const entry = /^- \[(.+?)\]\(https:\/\/quillpane\.shreyam1008\.com\.np\/[^)]*\)(.*)$/.exec(line);
    return entry && words.every(word => `quillpane ${entry[1]} ${entry[2]}`.toLowerCase().includes(word));
  });
  return send(`# Search results\n\n${matches.slice(0, 10).join('\n') || 'No matching public guides.'}\n`);
}

function withAcceptVary(headers) {
  const values = new Set(
    (headers.get('Vary') ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)
  );
  values.add('Accept');
  headers.set('Vary', [...values].join(', '));
}

function copyResponse(response, contentType) {
  const headers = new Headers(response.headers);
  withAcceptVary(headers);
  if (contentType) headers.set('Content-Type', contentType);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/.well-known/search') return search(request, url, env.ASSETS);
    const isRoot = url.pathname === '/' || url.pathname === '/index.html';
    const isHeadOrGet = request.method === 'GET' || request.method === 'HEAD';

    if (isRoot && isHeadOrGet && acceptsMarkdown(request)) {
      const markdownURL = new URL('/llms.txt', request.url);
      const markdownRequest = new Request(markdownURL, request);
      const markdownResponse = await env.ASSETS.fetch(markdownRequest);
      if (markdownResponse.ok) {
        return copyResponse(markdownResponse, 'text/markdown; charset=utf-8');
      }
    }

    const response = await env.ASSETS.fetch(request);
    return isRoot && isHeadOrGet ? copyResponse(response) : response;
  },
};
