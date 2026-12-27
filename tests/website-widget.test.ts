import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { normalizeWebsiteOpacity, normalizeWebsiteUrl, normalizeWebsiteViewport, type WebsiteViewport } from '../src/websiteUrl.ts';

test('website URLs accept HTTPS DNS hosts and reject unsafe or local addresses', () => {
  assert.equal(normalizeWebsiteUrl(' HTTPS://Example.com/overlay?q=1 '), 'https://example.com/overlay?q=1');
  for (const url of [
    'https://localhost./', 'https://app.localhost/', 'https://localhost.localdomain/', 'https://home.local/', 'https://app.home.arpa/',
    'https://printer/', 'https://127.0.0.1/', 'https://0x7f000001/', 'https://127.1/',
    'https://192.168.10.1/', 'https://[::1]/', 'https://user:pass@example.com/',
    'http://example.com', 'javascript:alert(1)', 'data:text/html,test', 'https://bad\\example.com/',
    'https://example.com/' + 'a'.repeat(500),
  ]) assert.equal(normalizeWebsiteUrl(url), '', url);
});

test('website viewport bounds are applied before storing the dimensions', () => {
  assert.deepEqual(normalizeWebsiteViewport({ width: 9999, height: 99 }), { width: 3840, height: 100 });
  assert.equal(normalizeWebsiteViewport({ width: NaN, height: 720 }), undefined);
  assert.equal(normalizeWebsiteViewport(undefined), undefined);
});

test('website opacity is bounded and older widgets default to fully opaque', () => {
  assert.equal(normalizeWebsiteOpacity(undefined), 100);
  assert.equal(normalizeWebsiteOpacity(-1), 0);
  assert.equal(normalizeWebsiteOpacity(120), 100);
  assert.equal(normalizeWebsiteOpacity(39.8), 40);
});

test('website iframe requires visibility and explicit preview in the editor', async () => {
  const bundle = await build({ entryPoints: ['src/components/WebsiteWidget.tsx'], platform: 'node', format: 'cjs',
    jsx: 'automatic', bundle: true, packages: 'external', write: false });
  const compiled: { exports: unknown } = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), compiled, compiled.exports);
  const { WebsiteWidget } = compiled.exports as { WebsiteWidget: ComponentType<{
    url: string; language: 'de'; editor: boolean; visible: boolean; previewUrl?: string; viewport?: WebsiteViewport; frame?: WebsiteViewport; opacity?: number;
  }> };
  const url = 'https://example.com/';
  const source = (visible: boolean, editor = false, previewUrl?: string) =>
    renderToStaticMarkup(createElement(WebsiteWidget, { url, language: 'de', editor, visible, previewUrl }));
  assert.doesNotMatch(source(true, true), /<iframe/);
  assert.doesNotMatch(source(false, true, url), /<iframe/);
  assert.doesNotMatch(source(false), /<iframe/);
  assert.match(source(true, true, url), /<iframe/);
  assert.match(source(true), /sandbox="allow-scripts" referrerPolicy="no-referrer"/i);
  assert.doesNotMatch(source(true), /allow-same-origin|allow-popups|allow-top-navigation/);
  const scaled = renderToStaticMarkup(createElement(WebsiteWidget, {
    url, language: 'de', editor: false, visible: true,
    viewport: { width: 1920, height: 1080 }, frame: { width: 480, height: 300 },
    opacity: 40,
  }));
  assert.match(scaled, /opacity:0\.4/);
  assert.match(scaled, /width:1920px;height:1080px;left:0;top:15px;transform:scale\(0\.25\)/);
  assert.doesNotMatch(source(true), /transform:scale/);
});
