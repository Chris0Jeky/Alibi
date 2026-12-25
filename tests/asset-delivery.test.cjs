const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  vm = require('node:vm'),
  crypto = require('node:crypto');
const source = fs.readFileSync(
  require('node:path').join(__dirname, '../src/asset-delivery.js'),
  'utf8',
);
const bytes = Buffer.from('fixture image bytes');
const entry = {
  urls: ['https://cdn.example/image.webp', './assets/enhanced-fixture.webp'],
  bytes: bytes.length,
  mime: 'image/webp',
  sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
};
const response = (body = bytes, status = 200, type = 'image/webp') =>
  new Response(body, { status, headers: { 'Content-Type': type } });
function setup(fetcher = async () => response(), opts = {}) {
  const data = opts.sharedData || new Map(),
    calls = [],
    stored = new Map();
  const cache = {
    // Cache Storage consumes the supplied response once. Each match gets a
    // fresh response body, not a new branch of a previously matched stream.
    match: async (key) => {
      const hit = data.get(key);
      return hit && new Response(hit.bytes.slice(0), hit.init);
    },
    keys: async () => [...data.keys()].map((url) => ({ url })),
    delete: async (key) => data.delete(key.url || key),
    put: async (key, value) => {
      if (opts.quota) throw Error('Quota exceeded');
      data.set(key, {
        bytes: await value.arrayBuffer(),
        init: { status: value.status, statusText: value.statusText, headers: [...value.headers] },
      });
      opts.onStored?.(key);
    },
  };
  const context = {
    Blob,
    Response,
    URL,
    AbortController,
    Uint8Array,
    crypto: !opts.beforeDigest
      ? crypto.webcrypto
      : {
          subtle: {
            digest: async (...args) => {
              await opts.beforeDigest();
              return crypto.webcrypto.subtle.digest(...args);
            },
          },
        },
    setTimeout,
    clearTimeout,
    location: { href: 'https://app.example/' },
    navigator: { onLine: true, connection: { addEventListener() {} } },
    ALIBI_DELIVERY: { art: opts.entry || entry },
    localStorage: {
      getItem: (key) => stored.get(key),
      setItem: (key, value) => stored.set(key, value),
    },
    caches: {
      delete: async (name) => {
        (opts.deleted || []).push(name);
        if (opts.denied) throw Error('Denied');
        return true;
      },
      open: async () => {
        if (opts.denied) throw Error('Denied');
        return cache;
      },
    },
    fetch: async (url, options) => {
      calls.push({ url, options });
      return fetcher(url, options);
    },
  };
  vm.runInNewContext(source, context);
  return { api: context.AlibiDelivery, context, data, calls };
}
test('CDN bytes are verified, cached under a local fingerprint, and reused offline', async () => {
  const stored = Promise.withResolvers();
  const x = setup(undefined, { onStored: stored.resolve });
  assert.equal(await (await x.api.resolve('art')).text(), bytes.toString());
  await stored.promise;
  assert.equal(x.data.size, 1);
  x.context.navigator.onLine = false;
  assert.ok(await x.api.resolve('art'));
  assert.equal(x.calls.length, 1);
  assert.equal(x.calls[0].options.credentials, 'omit');
  assert.equal(x.calls[0].options.mode, 'cors');
  assert.equal(x.calls[0].options.redirect, 'error');
});
// Hold verification open across an exact virtual time boundary. The 4-second
// budget spans fetch + validation; valid bytes arriving late must not be cached.
for (const elapsed of [3999, 4000]) {
  test('in-flight CDN validation at ' + elapsed + 'ms respects the request deadline', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const started = Promise.withResolvers(),
      release = Promise.withResolvers(),
      stored = Promise.withResolvers();
    const x = setup(undefined, {
      onStored: stored.resolve,
      beforeDigest() {
        started.resolve();
        return release.promise;
      },
    });
    const pending = x.api.resolve('art');
    await started.promise;
    assert.equal(x.calls.length, 1);
    const signal = x.calls[0].options.signal;
    assert.equal(signal.aborted, false);
    t.mock.timers.tick(elapsed);
    assert.equal(signal.aborted, elapsed === 4000);
    release.resolve();
    const result = await pending;
    if (elapsed < 4000) {
      assert.equal(await result.text(), bytes.toString());
      await stored.promise;
      assert.equal(x.data.size, 1);
    } else {
      assert.equal(result, null);
      assert.equal(x.data.size, 0);
    }
    assert.equal(x.calls.length, 1);
  });
}
test('CDN errors fall through to same-origin bytes', async () => {
  const x = setup(async (url) => {
    if (url.startsWith('https:')) throw Error('CORS');
    return response();
  });
  assert.ok(await x.api.resolve('art'));
  assert.equal(x.calls.length, 2);
});
for (const [label, value] of [
  ['non-OK', () => response(bytes, 500)],
  ['HTML', () => response(bytes, 200, 'text/html')],
  ['partial', () => response(bytes, 206)],
  ['oversize', () => response(Buffer.alloc(100))],
  ['truncated', () => response(bytes.subarray(0, bytes.length - 1))],
  ['wrong hash', () => response(Buffer.alloc(bytes.length))],
  ['opaque', () => ({ ok: false, type: 'opaque' })],
]) {
  test(label + ' cannot replace or poison offline artwork', async () => {
    const x = setup(async () => value());
    assert.equal(await x.api.resolve('art'), null);
    assert.equal(x.data.size, 0);
  });
}
test('offline, save-data, slow connection, hidden and user preference skip new fetches', async () => {
  for (const configure of [
    (x) => (x.context.navigator.onLine = false),
    (x) => (x.context.navigator.connection.saveData = true),
    (x) => (x.context.navigator.connection.effectiveType = '2g'),
    (x) => (x.context.document = { hidden: true }),
    (x) => x.api.setMode('local'),
    (x) => (x.context.ALIBI_CONFIG = { standalone: true }),
  ]) {
    const x = setup();
    configure(x);
    assert.equal(await x.api.resolve('art'), null);
    assert.equal(x.calls.length, 0);
  }
});
test('denied storage and quota retain online enhancement without breaking play', async () => {
  for (const opts of [{ denied: true }, { quota: true }]) {
    const x = setup(undefined, opts);
    assert.ok(await x.api.resolve('art'));
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(x.data.size, 0);
  }
});
test('each hung URL gets a bounded attempt before the local fallback', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const started = entry.urls.map(() => Promise.withResolvers());
  const x = setup((url, { signal }) => {
    const attempt = entry.urls.indexOf(url);
    started[attempt].resolve(signal);
    return new Promise((_, reject) =>
      signal.addEventListener('abort', () => reject(Error('Aborted')), { once: true }),
    );
  });
  const request = x.api.resolve('art');
  for (const attempt of started) {
    const signal = await attempt.promise;
    t.mock.timers.tick(3999);
    assert.equal(signal.aborted, false);
    t.mock.timers.tick(1);
    assert.equal(signal.aborted, true);
  }
  assert.equal(await request, null);
  assert.deepEqual(
    x.calls.map(({ url }) => url),
    entry.urls,
  );
  assert.equal(x.data.size, 0);
});

test('leaving the route cancels an already-started fetch without trying the fallback URL', async () => {
  const started = Promise.withResolvers();
  const x = setup((url, { signal }) => {
    started.resolve(signal);
    return new Promise((_, reject) =>
      signal.addEventListener('abort', () => reject(Error('Aborted')), { once: true }),
    );
  });
  const controller = new AbortController();
  const pending = x.api.resolve('art', controller.signal);
  const signal = await started.promise;
  assert.equal(signal.aborted, false);
  controller.abort();
  assert.equal(signal.aborted, true);
  assert.equal(await pending, null);
  assert.equal(x.calls.length, 1);
  assert.equal(x.data.size, 0);
});
test('independent tabs racing writes stay within eight slots and never return another image', async () => {
  const sharedData = new Map(),
    lastWriter = new Map();
  const tabs = Array.from({ length: 32 }, (_, i) => {
    const body = Buffer.from('different image ' + i);
    const image = {
      ...entry,
      bytes: body.length,
      sha256: crypto.createHash('sha256').update(body).digest('hex'),
    };
    const stored = Promise.withResolvers();
    const client = setup(async () => response(body), {
      sharedData,
      entry: image,
      onStored(key) {
        lastWriter.set(key, i);
        stored.resolve();
      },
    });
    return { body, client, stored: stored.promise };
  });
  const results = await Promise.all(tabs.map((t) => t.client.api.resolve('art')));
  for (let i = 0; i < tabs.length; i++)
    assert.equal(await results[i].text(), tabs[i].body.toString());
  await Promise.all(tabs.map((tab) => tab.stored));
  assert.ok(sharedData.size > 1 && sharedData.size <= 8);
  const survivors = new Set(lastWriter.values());
  assert.equal(survivors.size, sharedData.size);
  // Keep the 32 reads sequential, including collisions, just as on the
  // original fixture. A missing final writer is a failure, not a cache miss.
  for (const [i, { body, client }] of tabs.entries()) {
    client.context.navigator.onLine = false;
    const cached = await client.api.resolve('art');
    if (survivors.has(i)) {
      assert.ok(cached, 'the final writer can read its own slot offline: tab ' + i);
      assert.equal(await cached.text(), body.toString());
    } else {
      assert.equal(cached, null, 'the overwritten writer must fall back: tab ' + i);
    }
    assert.equal(client.calls.length, 1);
  }
});

test('retirement deletes only the known legacy image cache without delaying use', async () => {
  const deleted = [];
  const x = setup(undefined, { deleted });
  assert.ok(await x.api.resolve('art'));
  assert.deepEqual(deleted, ['alibi-enhanced-images-v1']);
});
