import { setTimeout as delay } from 'node:timers/promises';

const host = 'https://world.openfoodfacts.org';
const fields = 'code,product_name,brands,quantity,lang,lc,ingredients_text,ingredients_text_en,ingredients_text_ru,ingredients_text_kk,allergens,traces,countries_tags,categories_tags,last_modified_t,rev';
export const offRights = Object.freeze({
  status: 'pending',
  basis: 'Open Food Facts database ODbL; individual database contents DbCL. Review terms and packaging rights before redistribution.',
  attribution: 'Open Food Facts contributors',
  url: 'https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/',
});

export const barcodeFormat = value => typeof value === 'string' && /^(?:\d{8}|\d{12,14})$/u.test(value);
const language = value => typeof value === 'string' ? value.toLowerCase().split('-')[0] : null;
const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const tag = value => typeof value === 'string' && /^[a-z]{2}:[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value);

async function json(response) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '', size = 0;
  try {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) throw Error('size');
      text += decoder.decode(chunk, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw error;
    throw Error('off_invalid_response');
  }
}

function retryDelay(value, now, attempt) {
  if (/^\d+$/u.test(value ?? '')) return Number(value) * 1000;
  const milliseconds = /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/u.test(value ?? '')
    ? Date.parse(value) - now : NaN;
  return Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 1000 * (attempt + 1);
}

export function createOpenFoodFacts({ userAgent, fetcher = fetch, sleep = delay, now = Date.now, timeoutMs = 8000 } = {}) {
  if (typeof userAgent !== 'string' || !/^[\w.-]+\/[\w.-]+ \((?:https:\/\/[^\s()]+|[^\s()@]+@[^\s()@]+)\)$/u.test(userAgent) ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15000) throw Error('off_invalid_configuration');
  let nextAt = 0;
  let pending = Promise.resolve();

  async function request(url) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const wait = nextAt - now();
      if (wait > 30000) throw Error('off_rate_limited');
      if (wait > 0) await sleep(wait);
      nextAt = now() + 6500;
      const signal = AbortSignal.timeout(timeoutMs);
      try {
        const response = await fetcher(url, { redirect: 'error', headers: { 'User-Agent': userAgent, Accept: 'application/json' }, signal });
        if (response.ok) return await json(response);
        const after = retryDelay(response.headers.get('retry-after'), now(), attempt);
        await response.body?.cancel();
        if (response.status === 404) return null;
        if (response.status !== 429 && response.status < 500) throw Error('off_http_error');
        nextAt = Math.max(nextAt, now() + after);
        if (after > 30000 || attempt === 2) throw Error(response.status === 429 ? 'off_rate_limited' : 'off_unavailable');
      } catch (error) {
        if (!signal.aborted) throw error instanceof Error && /^off_[a-z_]+$/u.test(error.message) ? error : Error('off_unavailable');
        if (attempt === 2) throw Error('off_timeout');
      }
    }
    throw Error('off_unavailable');
  }

  function get(url) {
    const result = pending.then(() => request(url));
    pending = result.catch(() => {});
    return result;
  }

  function capture(raw, requestUrl) {
    return { kind: 'open_food_facts', locator: barcodeFormat(raw.code) ? raw.code : null,
      url: barcodeFormat(raw.code) ? `${host}/product/${raw.code}` : null,
      request_url: requestUrl.href, retrieved_at: new Date(now()).toISOString(), rights: { ...offRights }, raw };
  }

  return {
    async lookup(barcode) {
      if (!barcodeFormat(barcode)) throw Error('off_invalid_barcode');
      const url = new URL(`/api/v3/product/${barcode}`, host);
      url.searchParams.set('fields', fields);
      const result = await get(url);
      if (result === null) return null;
      if (!['success', 'success_with_warnings'].includes(result?.status) ||
          !isObject(result.product) || !barcodeFormat(result.product.code) ||
          result.product.code.padStart(14, '0') !== barcode.padStart(14, '0')) throw Error('off_invalid_response');
      return capture(result.product, url);
    },
    async search({ country, category, brand, originalLanguage, pages = 1, pageSize = 12 } = {}) {
      if ((!country && !category && !brand) || [country, category].some(value => value !== undefined && !tag(value)) ||
          (brand !== undefined && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(brand)) ||
          (originalLanguage !== undefined && !['en', 'ru', 'kk'].includes(originalLanguage)) ||
          !Number.isInteger(pages) || pages < 1 || pages > 5 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 20) {
        throw Error('off_invalid_search');
      }
      const url = new URL('/api/v2/search', host);
      url.searchParams.set('fields', fields);
      url.searchParams.set('page_size', String(pageSize));
      for (const [key, value] of Object.entries({ countries_tags: country, categories_tags: category, brands_tags: brand })) {
        if (value) url.searchParams.set(key, value);
      }
      const captures = [];
      for (let page = 1; page <= pages; page++) {
        url.searchParams.set('page', String(page));
        const result = await get(url);
        if (!Array.isArray(result?.products) || result.products.length > pageSize || result.products.some(p => !isObject(p)) ||
            (result.page !== undefined && Number(result.page) !== page)) throw Error('off_invalid_response');
        for (const raw of result.products) {
          if ((!country || (Array.isArray(raw.countries_tags) && raw.countries_tags.includes(country))) &&
              (!originalLanguage || language(raw.lang ?? raw.lc) === originalLanguage)) captures.push(capture(raw, url));
        }
        if (result.products.length < pageSize || (Number.isSafeInteger(result.count) && page * pageSize >= result.count)) break;
      }
      return captures;
    },
  };
}
