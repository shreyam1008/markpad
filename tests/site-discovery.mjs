import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import worker from '../docs/_worker.js';

const read = file => readFile(new URL('../docs/' + file, import.meta.url), 'utf8');
const host = 'https://quillpane.shreyam1008.com.np/';
const page = (path, accept = 'text/markdown', method = 'GET') => worker.fetch(
  new Request(host + path, { method, headers: { Accept: accept } }),
  { ASSETS: { async fetch(request) {
    assert.ok([host, host + 'llms.txt'].includes(request.url));
    return new Response(await read(request.url === host ? 'index.html' : 'llms.txt'));
  } } },
);

test('the browser release lookup uses the same version as the download page', async () => {
  const script = await read('webmcp.js');
  const html = await read('index.html');
  const version = JSON.parse(await read('openapi.json')).info.version;
  const tools = new Map();
  const document = {
    modelContext: { registerTool(tool) { tools.set(tool.name, tool); } },
    getElementById(id) {
      return { textContent: html.split(`id="${id}">`)[1].split('</script>')[0] };
    },
  };
  const window = { location: new URL(host), addEventListener() {} };
  runInNewContext(script, { document, window, navigator: {}, AbortController });
  const release = tools.get('get_quillpane_release').execute({});
  assert.equal(release.version, version);
  assert.equal(release.url, `https://github.com/shreyam1008/markpad/releases/tag/v${version}`);
  assert.ok(tools.has('open_quillpane_resource'));
});

test('the skill digest and documentation search match shipped public files', async () => {
  const [skill] = JSON.parse(await read('.well-known/agent-skills/index.json')).skills;
  const text = await read(new URL(skill.url).pathname.slice(1));
  assert.equal(skill.digest, 'sha256:' + createHash('sha256').update(text).digest('hex'));
  assert.ok(text.includes(`description: ${skill.description}\n`));
  assert.match(await (await page('')).text(), /^---\nagent:/);
  assert.match(await (await page('', 'text/markdown;q=0')).text(), /name="agent:endpoint"/);
  const route = '.well-known/search?q=';
  assert.match(await (await page(route + 'about')).text(), /^# Search results\n\n- \[About Quillpane\]/);
  assert.match(await (await page(route + 'task+board')).text(), /markdown-task-board\//);
  assert.match(await (await page(route + 'unlikely000')).text(), /No matching/);
  assert.equal((await page(route + 'x'.repeat(129))).status, 400);
  assert.equal((await page(route + 'about', '*/*', 'POST')).status, 405);
  assert.equal((await page(route + 'about', '*/*', 'HEAD')).body, null);
});
