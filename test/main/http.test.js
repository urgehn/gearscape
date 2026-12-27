import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HttpError, userAgent, createHttp } from '../../src/main/http.js';

const UA = 'GearScape/2.0.0 (OSRS account helper)';
const LATEST = 'https://prices.runescape.wiki/api/v2/osrs/latest';
const MAPPING = 'https://prices.runescape.wiki/api/v2/osrs/mapping';
const HISCORES = 'https://secure.runescape.com/m=hiscore_oldschool/index_lite.json?player=Test%20Main';
const HTML_PAGE = '<!DOCTYPE html><html><head><title>Just a moment...</title></head><body></body></html>';

// The parts of a fetch Response that the client reads.
// headers: more of them, by their names in small letters.
function fakeResponse({ status = 200, contentType = 'application/json', body = '{}', headers = {} } = {}) {
  const all = { 'content-type': contentType, ...headers };
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => all[name.toLowerCase()] ?? null },
    text: vi.fn(async () => body),
  };
}

function answering(options) {
  const response = fakeResponse(options);
  const fetchImpl = vi.fn(async () => response);
  return { fetchImpl, response };
}

// Behaves like fetch against a silent server: pending until the signal aborts, then rejects.
function silentServer() {
  return vi.fn((url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('This operation was aborted', 'AbortError')));
  }));
}

function deferred() {
  let resolve;
  const promise = new Promise((res) => { resolve = res; });
  return { promise, resolve };
}

// Resolves with the error a promise rejects with, and fails the test when it does not reject.
async function failure(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the request to fail');
}

// Runs promise callbacks that are already queued, without moving the clock.
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('userAgent', () => {
  it('names the app, its version and its purpose', () => {
    expect(userAgent('2.0.0')).toBe('GearScape/2.0.0 (OSRS account helper)');
    expect(userAgent('2.0.0', {})).toBe('GearScape/2.0.0 (OSRS account helper)');
  });

  it('names where to reach the makers when given an address', () => {
    expect(userAgent('2.0.0', { contact: 'https://github.com/example/gearscape' }))
      .toBe('GearScape/2.0.0 (OSRS account helper; +https://github.com/example/gearscape)');
  });

  // It goes out in a header: nothing but a plain address of the web may stand there.
  it('refuses a contact that is not a plain https address', () => {
    for (const contact of ['', 'github.com/example', 'http://example.com/x', 'https://example.com/a b', 'https://example.com/a)\r\nX-Evil: 1', 'mailto:someone@example.com', 7, null]) {
      expect(() => userAgent('2.0.0', { contact }), String(contact)).toThrow(TypeError);
    }
  });
});

describe('HttpError', () => {
  it('is an Error that carries url, status and kind', () => {
    const error = new HttpError('boom', { url: LATEST, status: 503, kind: 'status' });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('HttpError');
    expect(error.message).toBe('boom');
    expect(error).toMatchObject({ url: LATEST, status: 503, kind: 'status' });
  });

  it('has a null status unless one is given', () => {
    expect(new HttpError('boom', { url: LATEST, kind: 'network' }).status).toBeNull();
  });

  it('knows how long the server asked to be left alone, or null', () => {
    expect(new HttpError('boom', { url: LATEST, status: 429, kind: 'status' }).retryAfterMs).toBeNull();
    expect(new HttpError('boom', { url: LATEST, status: 429, kind: 'status', retryAfterMs: 5000 }).retryAfterMs).toBe(5000);
  });
});

describe('Retry-After', () => {
  const NOW = Date.UTC(2026, 11, 27, 12);
  const httpDate = (ms) => new Date(ms).toUTCString();
  // What a 429 with those headers is said to ask for, our clock standing at NOW.
  const asked = async (headers, status = 429) => {
    vi.setSystemTime(NOW);
    const http = createHttp({ fetchImpl: answering({ status, contentType: 'text/html', body: '', headers }).fetchImpl, userAgent: UA });
    return (await failure(http.getJson(HISCORES))).retryAfterMs;
  };

  it('is read as a number of seconds', async () => {
    expect(await asked({ 'retry-after': '120' })).toBe(120_000);
    expect(await asked({ 'retry-after': '5' })).toBe(5000);
    expect(await asked({ 'retry-after': ' 30 ' })).toBe(30_000);
    expect(await asked({ 'retry-after': '0' })).toBe(0);
    expect(await asked({ 'retry-after': '3600' }, 503)).toBe(3_600_000);
  });

  it('is read as a date, held against the time the answer itself gives', async () => {
    // Our clock is an hour off: what counts is how long after its own Date the server said.
    const sent = NOW - 60 * 60_000;
    expect(await asked({ 'retry-after': httpDate(sent + 10 * 60_000), date: httpDate(sent) })).toBe(600_000);
    expect(await asked({ 'retry-after': httpDate(sent + 10 * 60_000), date: httpDate(sent + 60 * 60_000 * 3) })).toBe(0);
  });

  it('is held against our clock where the answer gives no time, or one that cannot be read', async () => {
    expect(await asked({ 'retry-after': httpDate(NOW + 10 * 60_000) })).toBe(600_000);
    expect(await asked({ 'retry-after': httpDate(NOW + 10 * 60_000), date: 'yesterday' })).toBe(600_000);
    // A date that is past already asks for nothing, and never for less than that.
    expect(await asked({ 'retry-after': httpDate(NOW - 10 * 60_000) })).toBe(0);
  });

  it('is null where the header is missing or says nothing that can be read', async () => {
    expect(await asked({})).toBeNull();
    for (const value of ['', '-3', 'soon', '1.5', '12 minutes', '3e2', '0x10', '2026-12-27T12:10:00Z', '27 Dec 2026', '9'.repeat(400)]) {
      expect(await asked({ 'retry-after': value }), value).toBeNull();
    }
  });

  it('is null for a failure that is no status', async () => {
    vi.setSystemTime(NOW);
    const page = createHttp({ fetchImpl: answering({ contentType: 'text/html', body: HTML_PAGE, headers: { 'retry-after': '120' } }).fetchImpl, userAgent: UA });
    expect(await failure(page.getJson(HISCORES))).toMatchObject({ kind: 'content-type', retryAfterMs: null });
    const offline = createHttp({ fetchImpl: vi.fn(async () => { throw new TypeError('fetch failed'); }), userAgent: UA });
    expect(await failure(offline.getJson(HISCORES))).toMatchObject({ kind: 'network', retryAfterMs: null });
  });

  it('is read by every kind of request', async () => {
    vi.setSystemTime(NOW);
    const http = createHttp({ fetchImpl: answering({ status: 429, contentType: 'text/html', body: '', headers: { 'retry-after': '7' } }).fetchImpl, userAgent: UA });
    expect((await failure(http.getText(HISCORES))).retryAfterMs).toBe(7000);
    expect((await failure(http.ask(HISCORES, {}, async () => 'read'))).retryAfterMs).toBe(7000);
  });
});

describe('createHttp', () => {
  it('refuses to start without a fetch implementation', () => {
    expect(() => createHttp({ userAgent: UA })).toThrow(TypeError);
  });

  it.each([[undefined], ['']])('refuses to start with the User-Agent %j', (agent) => {
    expect(() => createHttp({ fetchImpl: vi.fn(), userAgent: agent })).toThrow(TypeError);
  });

  // Each of these would silently stall or fail every request.
  it.each([
    ['maxConcurrent 0', { maxConcurrent: 0 }],
    ['maxConcurrent 1.5', { maxConcurrent: 1.5 }],
    ['timeoutMs 0', { timeoutMs: 0 }],
    ['an infinite timeoutMs', { timeoutMs: Number.POSITIVE_INFINITY }],
  ])('refuses to start with %s', (label, limits) => {
    expect(() => createHttp({ fetchImpl: vi.fn(), userAgent: UA, ...limits })).toThrow(TypeError);
  });
});

describe('getJson', () => {
  it('returns the parsed body', async () => {
    const { fetchImpl } = answering({ body: '{"data":{"4151":{"high":1500000,"low":1480000}}}' });
    const http = createHttp({ fetchImpl, userAgent: UA });

    await expect(http.getJson(LATEST)).resolves.toEqual({ data: { 4151: { high: 1500000, low: 1480000 } } });
  });

  it('sends the app User-Agent, asks for JSON and passes an abort signal', async () => {
    const { fetchImpl } = answering();
    const http = createHttp({ fetchImpl, userAgent: UA });

    await http.getJson(LATEST);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(LATEST);
    expect(init.headers).toEqual({ 'User-Agent': UA, Accept: 'application/json' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    // Nothing is said of the browser cache unless it is asked for.
    expect(Object.hasOwn(init, 'cache')).toBe(false);
  });

  it('tells the time of the answer by the clock of the server when asked to', async () => {
    const seen = [];
    const ask = async (date) => {
      const { fetchImpl, response } = answering();
      const get = response.headers.get;
      response.headers.get = (name) => (name === 'date' ? date : get(name));
      await createHttp({ fetchImpl, userAgent: UA }).getJson(LATEST, { onDate: (at) => seen.push(at) });
    };
    await ask('Fri, 25 Dec 2026 16:11:15 GMT');
    // An answer that says no time, or none that can be read, tells nothing.
    await ask(null);
    await ask('soon');
    expect(seen).toEqual([Date.UTC(2026, 11, 25, 16, 11, 15)]);
  });

  // main/clock.js learns the time from this. An answer may come out of a cache, which can be months old and still say when it
  // was sent. So only an answer that was asked for past every cache on the computer tells the time.
  describe('onServerTime', () => {
    const DATE = 'Fri, 25 Dec 2026 16:11:15 GMT';
    const SENT = Date.UTC(2026, 11, 25, 16, 11, 15);
    // What is told of one answer with these headers, asked for with `ask`.
    async function told(headers, ask = (http) => http.getJson(LATEST, { noStore: true }), options = {}) {
      const onServerTime = vi.fn();
      const { fetchImpl } = answering({ headers, ...options });
      const http = createHttp({ fetchImpl, userAgent: UA, onServerTime });
      await ask(http).catch(() => {});
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      return onServerTime.mock.calls;
    }

    it('is told when the server sent an answer that no cache on the computer can have given', async () => {
      expect(await told({ date: DATE })).toEqual([[SENT]]);
      expect(await told({ date: DATE }, (http) => http.ask(LATEST, { noStore: true }, async () => 1))).toEqual([[SENT]]);
    });

    it('is told nothing of an answer that may be an old one', async () => {
      expect(await told({ date: DATE }, (http) => http.getJson(LATEST))).toEqual([]);
      expect(await told({ date: DATE }, (http) => http.getText(LATEST))).toEqual([]);
      expect(await told({ date: DATE }, (http) => http.ask(LATEST, {}, async () => 1))).toEqual([]);
    });

    it('is told nothing where a cache on the way kept the answer for more than a minute', async () => {
      for (const age of ['0', '59', '60']) expect(await told({ date: DATE, age }), age).toEqual([[SENT]]);
      for (const age of ['61', '86400', '-1', 'old', '']) expect(await told({ date: DATE, age }), age).toEqual([]);
    });

    it('is told nothing over a connection that anybody can answer', async () => {
      expect(await told({ date: DATE }, (http) => http.getJson(LATEST.replace('https:', 'http:'), { noStore: true }))).toEqual([]);
      expect(await told({ date: DATE }, (http) => http.getJson('no address', { noStore: true }))).toEqual([]);
    });

    it('is told of an answer that refuses too, since its time is as good', async () => {
      expect(await told({ date: DATE }, undefined, { status: 429 })).toEqual([[SENT]]);
      expect(await told({ date: DATE }, undefined, { status: 503 })).toEqual([[SENT]]);
      expect(await told({ date: DATE }, undefined, { contentType: 'text/html', body: HTML_PAGE })).toEqual([[SENT]]);
    });

    it('is told nothing where the answer says no time that can be read', async () => {
      for (const headers of [{}, { date: 'soon' }, { date: '2026-12-25T16:11:15Z' }, { date: '1' }]) expect(await told(headers), JSON.stringify(headers)).toEqual([]);
    });

    it('fails no request, whatever it does and whatever the answer looks like', async () => {
      const { fetchImpl } = answering({ headers: { date: DATE }, body: '[1]' });
      const onServerTime = () => { throw new Error('no clock'); };
      await expect(createHttp({ fetchImpl, userAgent: UA, onServerTime }).getJson(LATEST, { noStore: true })).resolves.toEqual([1]);
      const bare = createHttp({ fetchImpl: async () => ({ ok: true, status: 200 }), userAgent: UA, onServerTime: vi.fn() });
      await expect(bare.ask(LATEST, { noStore: true }, async () => 'read')).resolves.toBe('read');
    });
  });

  it('keeps an answer out of the browser cache on disk when asked to', async () => {
    const { fetchImpl } = answering();
    const http = createHttp({ fetchImpl, userAgent: UA });

    await http.getJson(LATEST, { noStore: true });

    expect(fetchImpl.mock.calls[0][1].cache).toBe('no-store');
  });

  it.each([
    ['application/json; charset=utf-8'],
    ['Application/JSON'],
    ['application/problem+json'],
  ])('accepts the content type %s', async (contentType) => {
    const { fetchImpl } = answering({ contentType, body: '[1,2,3]' });
    const http = createHttp({ fetchImpl, userAgent: UA });

    await expect(http.getJson(LATEST)).resolves.toEqual([1, 2, 3]);
  });

  it('reports a 404 as kind status with the status code, without reading the body', async () => {
    // The hiscores answer an unknown player with an HTML 404 page.
    const { fetchImpl, response } = answering({ status: 404, contentType: 'text/html', body: HTML_PAGE });
    const http = createHttp({ fetchImpl, userAgent: UA });

    const error = await failure(http.getJson(HISCORES));

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ kind: 'status', status: 404, url: HISCORES });
    expect(error.message).toBe('secure.runescape.com answered HTTP 404');
    expect(response.text).not.toHaveBeenCalled();
  });

  it.each([[400], [403], [429], [500], [503]])('reports HTTP %i as kind status', async (status) => {
    const { fetchImpl } = answering({ status, body: '{"error":"nope"}' });
    const http = createHttp({ fetchImpl, userAgent: UA });

    const error = await failure(http.getJson(LATEST));

    expect(error).toMatchObject({ kind: 'status', status });
  });

  it('reports an HTML page served with status 200 as kind content-type', async () => {
    // The wiki answers a rejected User-Agent with an HTML challenge page and status 200.
    const { fetchImpl, response } = answering({ contentType: 'text/html; charset=UTF-8', body: HTML_PAGE });
    const http = createHttp({ fetchImpl, userAgent: UA });

    const error = await failure(http.getJson(LATEST));

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ kind: 'content-type', status: 200, url: LATEST });
    expect(error.message).toBe('prices.runescape.wiki sent text/html instead of JSON');
    expect(response.text).not.toHaveBeenCalled();
  });

  it('reports a missing content type as kind content-type', async () => {
    const { fetchImpl } = answering({ contentType: null, body: '{"a":1}' });
    const http = createHttp({ fetchImpl, userAgent: UA });

    const error = await failure(http.getJson(LATEST));

    expect(error).toMatchObject({ kind: 'content-type', status: 200 });
    expect(error.message).toBe('prices.runescape.wiki sent no content type instead of JSON');
  });

  it('parses JSON served as text/plain when anyContentType is set', async () => {
    // GitHub raw serves .json files as text/plain.
    const { fetchImpl } = answering({ contentType: 'text/plain; charset=utf-8', body: '[{"id":4151,"name":"Abyssal whip"}]' });
    const http = createHttp({ fetchImpl, userAgent: UA });

    await expect(http.getJson(LATEST, { anyContentType: true })).resolves.toEqual([{ id: 4151, name: 'Abyssal whip' }]);
  });

  it('still rejects a body that is not JSON when anyContentType is set', async () => {
    const { fetchImpl } = answering({ contentType: 'text/plain; charset=utf-8', body: HTML_PAGE });
    const http = createHttp({ fetchImpl, userAgent: UA });

    const error = await failure(http.getJson(LATEST, { anyContentType: true }));

    expect(error).toMatchObject({ kind: 'parse', status: 200, url: LATEST });
  });

  it.each([['{"data":{"4151":'], ['']])('reports the invalid JSON body %j as kind parse', async (body) => {
    const { fetchImpl } = answering({ body });
    const http = createHttp({ fetchImpl, userAgent: UA });

    const error = await failure(http.getJson(LATEST));

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ kind: 'parse', status: 200, url: LATEST });
    expect(error.message).toBe('prices.runescape.wiki sent a body that is not valid JSON');
  });

  it('reports a rejected fetch as kind network and keeps the cause', async () => {
    const cause = new TypeError('fetch failed');
    const http = createHttp({ fetchImpl: vi.fn(async () => { throw cause; }), userAgent: UA });

    const error = await failure(http.getJson(LATEST));

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ kind: 'network', status: null, url: LATEST });
    expect(error.message).toBe('Could not reach prices.runescape.wiki');
    expect(error.cause).toBe(cause);
  });

  it('reports a fetch that throws before returning a promise as kind network', async () => {
    const http = createHttp({ fetchImpl: vi.fn(() => { throw new TypeError('Invalid URL'); }), userAgent: UA });

    const error = await failure(http.getJson('not a url'));

    expect(error).toMatchObject({ kind: 'network', status: null, url: 'not a url' });
    expect(error.message).toBe('Could not reach not a url');
  });

  it('reports a connection that drops while the body is read as kind network', async () => {
    const { fetchImpl, response } = answering();
    response.text = vi.fn(async () => { throw new TypeError('terminated'); });
    const http = createHttp({ fetchImpl, userAgent: UA });

    const error = await failure(http.getJson(LATEST));

    expect(error).toMatchObject({ kind: 'network', status: null });
  });
});

describe('timeout', () => {
  it('gives up after timeoutMs and aborts the request', async () => {
    const fetchImpl = silentServer();
    const http = createHttp({ fetchImpl, userAgent: UA, timeoutMs: 5000 });
    let settled = false;
    const result = failure(http.getJson(LATEST)).finally(() => { settled = true; });

    await vi.advanceTimersByTimeAsync(4999);
    const { signal } = fetchImpl.mock.calls[0][1];
    expect(settled).toBe(false);
    expect(signal.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    const error = await result;
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ kind: 'timeout', status: null, url: LATEST });
    expect(error.message).toBe('prices.runescape.wiki did not answer within 5 s');
    expect(signal.aborted).toBe(true);
  });

  it('waits 20 seconds by default', async () => {
    const http = createHttp({ fetchImpl: silentServer(), userAgent: UA });
    let settled = false;
    const result = failure(http.getJson(LATEST)).finally(() => { settled = true; });

    await vi.advanceTimersByTimeAsync(19999);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect((await result).kind).toBe('timeout');
  });

  it('covers the body as well as the headers', async () => {
    const { fetchImpl, response } = answering();
    response.text = vi.fn(() => new Promise(() => {}));
    const http = createHttp({ fetchImpl, userAgent: UA, timeoutMs: 5000 });
    const result = failure(http.getJson(LATEST));

    await vi.advanceTimersByTimeAsync(5000);

    expect(await result).toMatchObject({ kind: 'timeout', status: null });
  });

  it('frees the slot even when fetch ignores the abort signal', async () => {
    const fetchImpl = vi.fn()
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockImplementationOnce(async () => fakeResponse({ body: '{"ok":true}' }));
    const http = createHttp({ fetchImpl, userAgent: UA, timeoutMs: 1000, maxConcurrent: 1 });
    const first = failure(http.getJson(LATEST));
    const second = http.getJson(MAPPING);

    await settle();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);
    expect((await first).kind).toBe('timeout');
    await expect(second).resolves.toEqual({ ok: true });
  });

  it('starts counting when a request is sent, not while it waits in the queue', async () => {
    // Each answer takes 15 s. The second request is queued for 15 s and finishes at 30 s.
    const fetchImpl = vi.fn(() => new Promise((resolve) => {
      setTimeout(() => resolve(fakeResponse({ body: '"done"' })), 15000);
    }));
    const http = createHttp({ fetchImpl, userAgent: UA, timeoutMs: 20000, maxConcurrent: 1 });
    const both = expect(Promise.all([http.getJson(LATEST), http.getJson(MAPPING)])).resolves.toEqual(['done', 'done']);

    await vi.advanceTimersByTimeAsync(30000);

    await both;
  });

  it('leaves no timer running after a request settles', async () => {
    const ok = createHttp({ fetchImpl: answering().fetchImpl, userAgent: UA });
    const failing = createHttp({ fetchImpl: answering({ status: 500 }).fetchImpl, userAgent: UA });

    await ok.getJson(LATEST);
    await failure(failing.getJson(LATEST));

    expect(vi.getTimerCount()).toBe(0);
  });

  it('aborts the signal after an error answer so the unread body is released', async () => {
    const { fetchImpl } = answering({ status: 404, contentType: 'text/html', body: HTML_PAGE });
    const http = createHttp({ fetchImpl, userAgent: UA });

    await failure(http.getJson(HISCORES));

    expect(fetchImpl.mock.calls[0][1].signal.aborted).toBe(true);
  });
});

describe('concurrency', () => {
  // A fetch whose answers are released by hand, and which records how many requests are open
  // from the moment fetch is called until the body has been read.
  function gatedServer() {
    const server = { gates: [], open: 0, peak: 0 };
    server.fetchImpl = vi.fn(async (url) => {
      server.open += 1;
      server.peak = Math.max(server.peak, server.open);
      const gate = deferred();
      server.gates.push(gate);
      await gate.promise;
      const response = fakeResponse();
      response.text = vi.fn(async () => {
        server.open -= 1;
        return JSON.stringify({ url });
      });
      return response;
    });
    return server;
  }

  const numbered = (count) => Array.from({ length: count }, (_, i) => `${LATEST}?id=${i + 1}`);

  it('never has more than maxConcurrent requests in flight and starts them in order', async () => {
    const server = gatedServer();
    const http = createHttp({ fetchImpl: server.fetchImpl, userAgent: UA, maxConcurrent: 2 });
    const urls = numbered(5);
    const results = Promise.all(urls.map((url) => http.getJson(url)));

    await settle();
    expect(server.fetchImpl).toHaveBeenCalledTimes(2);

    for (let i = 0; i < urls.length; i += 1) {
      server.gates[i].resolve();
      await settle();
      expect(server.fetchImpl).toHaveBeenCalledTimes(Math.min(urls.length, i + 3));
      expect(server.open).toBeLessThanOrEqual(2);
    }

    expect(server.peak).toBe(2);
    expect(await results).toEqual(urls.map((url) => ({ url })));
    expect(server.fetchImpl.mock.calls.map(([url]) => url)).toEqual(urls);
  });

  it('allows two requests at a time by default', async () => {
    const server = gatedServer();
    const http = createHttp({ fetchImpl: server.fetchImpl, userAgent: UA });

    numbered(4).forEach((url) => { http.getJson(url); });
    await settle();

    expect(server.fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('sends one request at a time when maxConcurrent is 1', async () => {
    const server = gatedServer();
    const http = createHttp({ fetchImpl: server.fetchImpl, userAgent: UA, maxConcurrent: 1 });
    const results = Promise.all(numbered(3).map((url) => http.getJson(url)));

    for (let i = 0; i < 3; i += 1) {
      await settle();
      expect(server.fetchImpl).toHaveBeenCalledTimes(i + 1);
      server.gates[i].resolve();
    }

    await results;
    expect(server.peak).toBe(1);
  });

  it('starts the next request after one fails', async () => {
    const fetchImpl = vi.fn()
      .mockImplementationOnce(async () => fakeResponse({ status: 500, contentType: 'text/html', body: '' }))
      .mockImplementationOnce(async () => fakeResponse({ body: '[1,2]' }));
    const http = createHttp({ fetchImpl, userAgent: UA, maxConcurrent: 1 });
    const first = failure(http.getJson(LATEST));
    const second = http.getJson(MAPPING);

    expect((await first).kind).toBe('status');
    await expect(second).resolves.toEqual([1, 2]);
  });

  it('counts getText and getJson against the same limit', async () => {
    const server = gatedServer();
    const http = createHttp({ fetchImpl: server.fetchImpl, userAgent: UA, maxConcurrent: 1 });

    http.getJson(LATEST);
    http.getText(MAPPING);
    await settle();

    expect(server.fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('getText', () => {
  const WIKITEXT_URL = 'https://oldschool.runescape.wiki/w/Boss?action=raw';

  it('returns the body as text whatever the content type', async () => {
    const { fetchImpl } = answering({ contentType: 'text/x-wiki; charset=UTF-8', body: '{{Infobox Monster}}' });
    const http = createHttp({ fetchImpl, userAgent: UA });

    await expect(http.getText(WIKITEXT_URL)).resolves.toBe('{{Infobox Monster}}');
  });

  it('sends the app User-Agent without asking for JSON', async () => {
    const { fetchImpl } = answering({ contentType: 'text/x-wiki', body: '' });
    const http = createHttp({ fetchImpl, userAgent: UA });

    await http.getText(WIKITEXT_URL);

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(WIKITEXT_URL);
    expect(init.headers).toEqual({ 'User-Agent': UA });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('reports a non-2xx answer as kind status', async () => {
    const { fetchImpl } = answering({ status: 404, contentType: 'text/html', body: HTML_PAGE });
    const http = createHttp({ fetchImpl, userAgent: UA });

    const error = await failure(http.getText(WIKITEXT_URL));

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ kind: 'status', status: 404, url: WIKITEXT_URL });
  });

  it('reports a rejected fetch as kind network', async () => {
    const http = createHttp({ fetchImpl: vi.fn(async () => { throw new TypeError('fetch failed'); }), userAgent: UA });

    expect(await failure(http.getText(WIKITEXT_URL))).toMatchObject({ kind: 'network', status: null });
  });

  it('times out like getJson', async () => {
    const http = createHttp({ fetchImpl: silentServer(), userAgent: UA, timeoutMs: 5000 });
    const result = failure(http.getText(WIKITEXT_URL));

    await vi.advanceTimersByTimeAsync(5000);

    expect(await result).toMatchObject({ kind: 'timeout', status: null, url: WIKITEXT_URL });
  });
});

describe('ask', () => {
  const FILE = 'https://github.com/o/r/releases/download/v1.0.0/Setup.exe';

  it('hands the answer to the reader, and gives back what the reader makes of it', async () => {
    const { fetchImpl, response } = answering({ status: 206, body: 'x' });
    const http = createHttp({ fetchImpl, userAgent: UA });

    expect(await http.ask(FILE, {}, async (given) => [given === response, await given.text()])).toEqual([true, 'x']);
  });

  it('sends the headers it is given beside the User-Agent, and keeps the answer off the disk when asked to', async () => {
    const { fetchImpl } = answering();
    const http = createHttp({ fetchImpl, userAgent: UA });

    await http.ask(FILE, { headers: { Range: 'bytes=0-0' }, noStore: true }, () => null);
    await http.ask(FILE, {}, () => null);

    expect(fetchImpl.mock.calls[0][1]).toMatchObject({ headers: { 'User-Agent': UA, Range: 'bytes=0-0' }, cache: 'no-store' });
    expect(fetchImpl.mock.calls[1][1].headers).toEqual({ 'User-Agent': UA });
    expect(Object.hasOwn(fetchImpl.mock.calls[1][1], 'cache')).toBe(false);
  });

  it('lets go of a body the reader left unread', async () => {
    const { fetchImpl } = answering({ body: 'a very large file' });
    const http = createHttp({ fetchImpl, userAgent: UA });

    await http.ask(FILE, {}, () => null);

    expect(fetchImpl.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it('reports a status that is no success without calling the reader', async () => {
    const { fetchImpl } = answering({ status: 404 });
    const http = createHttp({ fetchImpl, userAgent: UA });
    const read = vi.fn();

    expect(await failure(http.ask(FILE, {}, read))).toMatchObject({ kind: 'status', status: 404 });
    expect(read).not.toHaveBeenCalled();
  });

  it('reports a connection that drops while the reader reads as kind network', async () => {
    const { fetchImpl } = answering();
    const http = createHttp({ fetchImpl, userAgent: UA });

    expect(await failure(http.ask(FILE, {}, async () => { throw new TypeError('terminated'); }))).toMatchObject({ kind: 'network', status: null });
  });
});

describe('postJson', () => {
  const VERIFY = 'https://api.gumroad.com/v2/licenses/verify';
  const FORM = { product_id: 'p', license_key: 'k' };

  it('sends a POST with a urlencoded body and parses the JSON reply', async () => {
    const { fetchImpl } = answering({ body: '{"success":true}' });
    const http = createHttp({ fetchImpl, userAgent: UA });

    expect(await http.postJson(VERIFY, FORM)).toEqual({ success: true });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(VERIFY);
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(init.headers.Accept).toBe('application/json');
    expect(init.headers['User-Agent']).toBe(UA);
    expect(init.body).toBe(new URLSearchParams(FORM).toString());
  });

  it('throws HttpError on a non-2xx reply, with the host but not the body', async () => {
    const { fetchImpl } = answering({ status: 404, body: '{"success":false}' });
    const http = createHttp({ fetchImpl, userAgent: UA });

    const error = await failure(http.postJson(VERIFY, FORM));

    expect(error.name).toBe('HttpError');
    expect(error).toMatchObject({ kind: 'status', status: 404 });
    expect(error.url).not.toContain('license_key');
    expect(error.message).toContain('api.gumroad.com');
    expect(error.message).not.toContain('license_key');
  });

  it('throws HttpError on a non-JSON reply', async () => {
    const { fetchImpl } = answering({ contentType: 'text/html', body: HTML_PAGE });
    const http = createHttp({ fetchImpl, userAgent: UA });

    expect(await failure(http.postJson(VERIFY, FORM))).toMatchObject({ name: 'HttpError', kind: 'content-type' });
  });
});
