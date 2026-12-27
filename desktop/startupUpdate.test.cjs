const test = require('node:test');
const assert = require('node:assert/strict');
const { checkStartupUpdate } = require('./startupUpdate.cjs');

const notes = 'https://github.com/DeEeLaBs/twitch-music-bot/releases/tag/v1.12.0';
const name = 'MusicBot-1.12.0-Windows-x64-Portable.zip';
const download = notes.replace('/tag/', '/download/') + '/' + name;
const release = {
  tag_name: 'v1.12.0', draft: false, prerelease: false,
  assets: [{ name, state: 'uploaded', browser_download_url: download }],
};

function fixture({ metadata = release, response = 0, ...overrides } = {}) {
  const opened = [];
  const prompts = [];
  const requests = [];
  const options = {
    platform: 'win32', arch: 'x64', releaseBuild: true, version: '1.9.9',
    window: { isDestroyed: () => false },
    fetchRelease: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, json: async () => metadata };
    },
    showMessageBox: async (_window, options) => {
      prompts.push(options);
      return { response: options.type === 'error' ? 0 : response };
    },
    openExternal: async url => { opened.push(url); },
    ...overrides,
  };
  return { run: () => checkStartupUpdate(options), opened, prompts, requests };
}

test('a newer Windows release shows versions and opens only the expected download', async () => {
  const f = fixture();
  await f.run();
  assert.equal(f.requests.length, 1);
  assert.ok(f.requests[0].options.signal instanceof AbortSignal);
  assert.equal(f.requests[0].options.redirect, 'error');
  assert.deepEqual(f.opened, [download]);
  assert.match(f.prompts[0].detail, /1\.9\.9.*1\.12\.0/s);
  assert.equal(f.prompts[0].defaultId, f.prompts[0].cancelId);
});

test('Later opens nothing and release notes open the official tag', async () => {
  for (const [response, expected] of [[1, []], [2, [notes]]]) {
    const f = fixture({ response });
    await f.run();
    assert.deepEqual(f.opened, expected);
  }
});

test('ineligible releases and environments do not prompt', async () => {
  for (const overrides of [
    { version: '1.12.0+build.1' }, { version: '2.0.0' },
    { metadata: { ...release, tag_name: 'v1.12.0-rc.1' } },
    { metadata: { ...release, draft: true } }, { metadata: { ...release, prerelease: true } },
    { arch: 'arm64' }, { releaseBuild: false }, { platform: 'linux' },
    { metadata: { ...release, assets: [{ ...release.assets[0], browser_download_url: 'https://example.com/file.zip' }] } },
  ]) {
    const f = fixture(overrides);
    await f.run();
    assert.deepEqual(f.prompts, []);
    assert.deepEqual(f.opened, []);
    if (overrides.releaseBuild === false || overrides.platform) assert.equal(f.requests.length, 0);
  }
});

test('network, rate-limit and window-close failures stay silent', async () => {
  for (const overrides of [
    { fetchRelease: async () => { throw new DOMException('Timed out', 'TimeoutError'); } },
    { fetchRelease: async () => ({ ok: false, status: 429 }) },
    { window: { isDestroyed: () => true } },
  ]) {
    const f = fixture(overrides);
    await f.run();
    assert.deepEqual(f.prompts, []);
  }
});

test('failure to open the confirmed download is shown in the app', async () => {
  const f = fixture({ openExternal: async () => { throw new Error('No browser'); } });
  await f.run();
  assert.equal(f.prompts[1].type, 'error');
});
