import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { createElement, type ReactNode } from 'react';
import { act, create } from 'react-test-renderer';
import { build } from 'esbuild';

test('OBS widget feed resubscribes after disconnect and cancels retry on unmount', async t => {
  const bundle = await build({
    entryPoints: ['src/components/StreamWidgets.tsx'],
    platform: 'node', format: 'cjs', bundle: true, packages: 'external', write: false,
  });
  const compiled: { exports: unknown } = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(
    createRequire(import.meta.url), compiled, compiled.exports,
  );
  const { useStreamFeed } = compiled.exports as { useStreamFeed: (token: string, preview: boolean) => unknown };
  const sockets: Socket[] = [];
  class Socket {
    messages: string[] = [];
    onopen?: () => void;
    onclose?: () => void;
    constructor() { sockets.push(this); }
    send(message: string) { this.messages.push(message); }
    close() { this.onclose?.(); }
  }
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const globals = globalThis as Record<string, unknown>;
  const events = new EventTarget();
  t.mock.property(globals, 'WebSocket', Socket);
  globals.IS_REACT_ACT_ENVIRONMENT = true;
  globals.window = Object.assign(events, { location: new URL('http://127.0.0.1:3000'), setTimeout, clearTimeout });
  t.after(() => {
    delete globals.window;
    delete globals.IS_REACT_ACT_ENVIRONMENT;
  });
  function Probe(): ReactNode {
    useStreamFeed('test', false);
    return null;
  }
  let root: ReturnType<typeof create> | undefined;
  await act(() => { root = create(createElement(Probe)); });
  const subscription = JSON.stringify({ type: 'subscribe_widgets', token: 'test' });
  try {
    sockets[0].onopen?.();
    assert.deepEqual(sockets[0].messages, [subscription]);
    sockets[0].close();
    t.mock.timers.tick(1000);
    sockets[1].onopen?.();
    assert.deepEqual(sockets[1].messages, [subscription]);
    sockets[1].close();
  } finally {
    await act(() => root?.unmount());
  }
  t.mock.timers.tick(2000);
  assert.equal(sockets.length, 2);
});
