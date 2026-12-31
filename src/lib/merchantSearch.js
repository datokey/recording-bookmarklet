import { MERCHANTS } from '../data/merchants.js';

export const MAX_MERCHANT_SUGGESTIONS = 20;
export const MERCHANT_COUNT = MERCHANTS.length;

const merchantLookup = new Map(MERCHANTS.map((name) => [name.toLowerCase(), name]));

export function cleanMerchantText(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

export function canonicalMerchantFor(text) {
  const cleaned = cleanMerchantText(text);
  if (!cleaned) return '';
  return merchantLookup.get(cleaned.toLowerCase()) || '';
}

export function searchMerchants(query, limit = MAX_MERCHANT_SUGGESTIONS) {
  const tokens = cleanMerchantText(query).toLowerCase().split(' ').filter(Boolean);
  const max = Math.max(1, Number(limit) || MAX_MERCHANT_SUGGESTIONS);
  if (!tokens.length) return MERCHANTS.slice(0, max);

  const starts = [];
  const contains = [];
  const first = tokens[0];

  for (const name of MERCHANTS) {
    const lower = name.toLowerCase();
    if (!tokens.every((token) => lower.includes(token))) continue;
    if (lower.startsWith(first)) {
      starts.push(name);
      if (starts.length >= max) break;
    } else {
      contains.push(name);
    }
  }

  return [...starts, ...contains].slice(0, max);
}
