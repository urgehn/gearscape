// HTTP client for the main process. Every request carries the app's User-Agent, is cut off
// after a timeout, waits its turn behind a cap on simultaneous requests, and fails with an
// HttpError whose `kind` says what went wrong. fetch is injected so tests need no network.

export class HttpError extends Error {
  // status is the HTTP status when the server gave an answer (kinds status, content-type and
  // parse) and null when no usable answer arrived (kinds timeout and network).
  // retryAfterMs: for how long a status that is no success asked to be left alone (Retry-After),
  // null where it did not say.
  constructor(message, { url, status = null, kind, cause, retryAfterMs = null } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'HttpError';
    this.url = url;
    this.status = status;
    this.kind = kind;
    this.retryAfterMs = retryAfterMs;
  }
}

// contact: the address of a page of the web where the makers can be reached, for a server that
// wants to know who asks. It goes out in a header, so nothing else may stand in it.
export function userAgent(version, { contact } = {}) {
  if (contact === undefined) return `GearScape/${version} (OSRS account helper)`;
  if (typeof contact !== 'string' || !/^https:\/\/[A-Za-z0-9._~/-]+$/.test(contact)) {
    throw new TypeError('userAgent: contact must be a plain https address');
  }
  return `GearScape/${version} (OSRS account helper; +${contact})`;
}

// The one form of a date a server writes in a header: "Sun, 27 Dec 2026 12:00:00 GMT". Anything
// else is not taken for a date, since Date.parse() makes a date of nearly everything.
const HTTP_DATE = /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/;

function headerDate(value) {
  if (typeof value !== 'string' || !HTTP_DATE.test(value.trim())) return null;
  const time = Date.parse(value.trim());
  return Number.isFinite(time) ? time : null;
}

// For how many seconds a cache on the way may have kept an answer that still tells the time.
const FRESH_SECONDS = 60;

// When the server sent this answer, by its own clock, or null where the answer is no witness of the present: it may come from
// a cache, of this computer (every request without no-store) or on the way (Age), or anybody may have sent it (no https).
function serverTimeOf(url, init, response) {
  if (init.cache !== 'no-store' || !/^https:/i.test(url)) return null;
  const age = response.headers.get('age');
  if (age !== null && !(/^\d+$/.test(age) && Number(age) <= FRESH_SECONDS)) return null;
  return headerDate(response.headers.get('date'));
}

// For how many ms an answer asks to be left alone: Retry-After as a whole number of seconds, or
// as a date. A date is held against the time the answer itself gives (Date), since our clock can
// be off, and against our clock where it gives none. Never below 0. null where the header is
// missing or says nothing that can be read.
function retryAfterOf(response) {
  const get = (name) => (typeof response.headers?.get === 'function' ? response.headers.get(name) : null);
  const value = get('retry-after');
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (/^\d+$/.test(text)) {
    const ms = Number(text) * 1000;
    return Number.isSafeInteger(ms) ? ms : null;
  }
  const until = headerDate(text);
  if (until === null) return null;
  return Math.max(0, until - (headerDate(get('date')) ?? Date.now()));
}

// Error messages name the host only: they are shown in the UI, and a hiscores URL contains
// the player's name.
function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return String(url);
  }
}

// Runs at most `max` tasks at once, the rest in the order they were queued.
function createLimiter(max) {
  const waiting = [];
  let active = 0;

  function startNext() {
    if (active >= max || waiting.length === 0) return;
    active += 1;
    const { task, resolve, reject } = waiting.shift();
    task().then(resolve, reject).finally(() => {
      active -= 1;
      startNext();
    });
  }

  return (task) => new Promise((resolve, reject) => {
    waiting.push({ task, resolve, reject });
    startNext();
  });
}

// onServerTime(ms): told when the server sent an answer, by the server's own clock, for each answer that shows what time it is
// now (serverTimeOf). One that throws fails no request.
export function createHttp({ fetchImpl, userAgent: agent, timeoutMs = 20000, maxConcurrent = 2, onServerTime = null } = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('createHttp: fetchImpl must be a function');
  }
  if (typeof agent !== 'string' || agent === '') {
    throw new TypeError('createHttp: userAgent must be a non-empty string');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError('createHttp: timeoutMs must be a positive number');
  }
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) {
    throw new TypeError('createHttp: maxConcurrent must be a whole number of at least 1');
  }

  const limit = createLimiter(maxConcurrent);

  function unreachable(url, cause) {
    return new HttpError(`Could not reach ${hostOf(url)}`, { url, kind: 'network', cause });
  }

  async function bodyText(url, response) {
    try {
      return await response.text();
    } catch (cause) {
      throw unreachable(url, cause);
    }
  }

  function tellTime(url, init, response) {
    if (onServerTime === null) return;
    try {
      const sentAt = serverTimeOf(url, init, response);
      if (sentAt !== null) onServerTime(sentAt);
    } catch {
      // The answer is what was asked for. The time only comes with it, where it has one.
    }
  }

  async function exchange(url, init, signal, readBody) {
    let response;
    try {
      response = await fetchImpl(url, { ...init, signal });
    } catch (cause) {
      throw unreachable(url, cause);
    }
    tellTime(url, init, response);
    if (!response.ok) {
      throw new HttpError(`${hostOf(url)} answered HTTP ${response.status}`, {
        url,
        status: response.status,
        kind: 'status',
        retryAfterMs: retryAfterOf(response),
      });
    }
    return readBody(response);
  }

  // The timeout starts when the request is sent, so time spent waiting in the queue does not
  // count against it. It is raced against the exchange instead of relying on fetch to reject
  // on abort: the slot is freed on time even if the fetch implementation ignores the signal.
  function request(url, init, readBody) {
    return limit(async () => {
      const controller = new AbortController();
      let timer;
      const timedOut = new Promise((resolve, reject) => {
        timer = setTimeout(() => {
          reject(new HttpError(`${hostOf(url)} did not answer within ${timeoutMs / 1000} s`, {
            url,
            kind: 'timeout',
          }));
        }, timeoutMs);
      });
      try {
        return await Promise.race([exchange(url, init, controller.signal, readBody), timedOut]);
      } finally {
        clearTimeout(timer);
        // Cancels a request that timed out and releases the connection when the body was left
        // unread (error answers, wrong content type). After a fully read answer it does nothing.
        controller.abort();
      }
    });
  }

  // Reads a JSON answer. Unless anyContentType is set, the content type is checked before the
  // body is read: an HTML error or challenge page served with status 200 must not reach
  // JSON.parse.
  function readJson(url, anyContentType) {
    return async (response) => {
      if (!anyContentType) {
        const mediaType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!mediaType.includes('json')) {
          throw new HttpError(`${hostOf(url)} sent ${mediaType || 'no content type'} instead of JSON`, {
            url,
            status: response.status,
            kind: 'content-type',
          });
        }
      }
      const text = await bodyText(url, response);
      try {
        return JSON.parse(text);
      } catch (cause) {
        throw new HttpError(`${hostOf(url)} sent a body that is not valid JSON`, {
          url,
          status: response.status,
          kind: 'parse',
          cause,
        });
      }
    };
  }

  // noStore: the answer must not reach the disk. Chromium's fetch keeps answers in a cache of its
  // own, in the app's folder, unless a request says no-store; it then is not read from there either.
  // onDate(ms): told when the server sent the answer, by the server's own clock, if the answer says so.
  function getJson(url, { anyContentType = false, noStore = false, onDate = null } = {}) {
    const headers = { 'User-Agent': agent, Accept: 'application/json' };
    const read = readJson(url, anyContentType);
    return request(url, noStore ? { headers, cache: 'no-store' } : { headers }, (response) => {
      const sentAt = onDate === null ? NaN : Date.parse(response.headers.get('date') ?? '');
      if (Number.isFinite(sentAt)) onDate(sentAt);
      return read(response);
    });
  }

  // The body travels in the request, never in the URL: HttpError keeps the url, so a license
  // key in it would end up in error objects.
  function postJson(url, body) {
    const headers = {
      'User-Agent': agent,
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    return request(url, { method: 'POST', headers, body: new URLSearchParams(body).toString() }, readJson(url, false));
  }

  function getText(url) {
    return request(url, { headers: { 'User-Agent': agent } }, (response) => bodyText(url, response));
  }

  // An answer that is more than its text: read(response) gets the answer itself, and what it gives back
  // is the result. A body it leaves unread is not downloaded.
  function ask(url, { headers = {}, noStore = false } = {}, read) {
    const init = { headers: { 'User-Agent': agent, ...headers } };
    return request(url, noStore ? { ...init, cache: 'no-store' } : init, async (response) => {
      try {
        return await read(response);
      } catch (cause) {
        throw unreachable(url, cause);
      }
    });
  }

  return { ask, getJson, getText, postJson };
}
