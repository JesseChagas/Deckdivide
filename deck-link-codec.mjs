import { readDeckBinary, writeDeckBinary } from './deck-link-binary.mjs';

const MAX_TEXT = 200000;
export const MAX_LINK_PAYLOAD = 119950;
export const DECK_DICTIONARY = 'deck-link-catalog-v2.json';
export const DECK_BINARY_MODULE = 'deck-link-binary.mjs';
let dictionaryPromise;

// The order in this catalog is part of the link format. Freeze the file after publication.
function dictionary() {
  if (!dictionaryPromise) {
    dictionaryPromise = fetch(new URL(DECK_DICTIONARY, import.meta.url)).then(response => {
      if (!response.ok) throw Error('catalog');
      return response.json();
    }).catch(error => {
      dictionaryPromise = undefined;
      throw error;
    });
  }
  return dictionaryPromise;
}

function encode64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decode64(encoded) {
  return Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
}

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encodePayload(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  if (bytes.length > MAX_TEXT) throw Error('large');
  const payload = encode64(await deflate(bytes));
  if (payload.length > MAX_LINK_PAYLOAD) throw Error('large');
  return payload;
}

export async function encodeBinaryPayload(compact) {
  const bytes = writeDeckBinary(compact);
  if (bytes.length > MAX_TEXT) throw Error('large');
  const compressed = await deflate(bytes);
  const payload = compressed.length < bytes.length ? 'Z3'+encode64(compressed) : 'B3'+encode64(bytes);
  if (payload.length > MAX_LINK_PAYLOAD) throw Error('large');
  return payload;
}

async function inflate(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_TEXT) throw Error('large');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return new Blob(chunks);
}

export async function decodePayload(payload) {
  if (typeof payload !== 'string' || !/^[A-Za-z0-9_-]+$/.test(payload) || payload.length > MAX_LINK_PAYLOAD) {
    throw Error('invalid');
  }
  if (payload.startsWith('B3')) return readDeckBinary(decode64(payload.slice(2)));
  if (payload.startsWith('Z3')) {
    const expanded = await inflate(decode64(payload.slice(2)));
    return readDeckBinary(new Uint8Array(await expanded.arrayBuffer()));
  }
  return JSON.parse(await (await inflate(decode64(payload))).text());
}

function imageToCode(imageId) {
  if (!/^[a-f0-9]{32}$/i.test(imageId || '')) return 0;
  return encode64(Uint8Array.from(imageId.match(/../g), pair => parseInt(pair, 16)));
}

function imageFromCode(encoded) {
  if (encoded == null || encoded === 0) return '';
  if (typeof encoded !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(encoded)) throw Error('invalid');
  return Array.from(decode64(encoded), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function compactDeck({ by, photo, deck }) {
  const { cards, sets } = await dictionary();
  const names = new Map(cards.map((name, index) => [name, index]));
  const editions = new Map(sets.map(([code], index) => [code, index]));
  const commanders = [];
  const rows = deck.cards.map((card, index) => {
    if (card.commander) commanders.push(index);
    const set = editions.get(card.code);
    // An edition label equal to the catalog entry only needs a reference to that entry.
    const edition = card.edition && set !== undefined && sets[set][1] === card.edition
      ? 1 : card.edition || 0;
    const row = [
      names.get(card.name) ?? card.name,
      card.quantity === 1 ? 0 : card.quantity,
      set ?? (card.code || ''),
      edition,
      card.language || 0,
      card.condition || 0,
      imageToCode(card.imageId)
    ];
    while (row.length > 1) {
      const last = row.length - 1;
      const empty = last === 2 ? row[last] === '' : row[last] === 0;
      if (!empty) break;
      row.pop();
    }
    return row;
  });
  return {v:2,a:by,n:deck.name,f:deck.format,b:deck.bracket?.level,m:commanders,c:rows,
    ...(photo?{p:photo}:{}),...(deck.summary?{s:deck.summary}:{})};
}

export async function expandDeck(data) {
  if (data?.v === 1) return data;
  if (![2,3].includes(data?.v) || !Array.isArray(data.c) || !data.c.length || data.c.length > 1000
      || !Array.isArray(data.m) || data.m.length > 2
      || data.m.some(index => !Number.isInteger(index) || index < 0 || index >= data.c.length)) throw Error('invalid');
  const dictionaryData = await dictionary();
  const commanders = new Set(data.m);
  const cards = data.c.map((row, index) => {
    if (!Array.isArray(row) || row.length < 1 || row.length > 7) throw Error('invalid');
    const [nameRef, quantity = 0, codeRef = '', editionRef = 0, language = 0, condition = 0, image = 0] = row;
    const name = typeof nameRef === 'string' ? nameRef
      : Number.isInteger(nameRef) ? dictionaryData.cards[nameRef] : undefined;
    const set = Number.isInteger(codeRef) ? dictionaryData.sets[codeRef] : undefined;
    if (typeof name !== 'string' || (typeof codeRef !== 'string' && !set) || (editionRef === 1 && !set)) {
      throw Error('invalid');
    }
    return {
      name, quantity: quantity === 0 ? 1 : quantity, commander: commanders.has(index),
      code: set?.[0] ?? codeRef, edition: editionRef === 1 ? set[1] : editionRef || '',
      language: language || '', condition: condition || '', imageId: imageFromCode(image)
    };
  });
  return {
    v: 1, by: data.a, ...(data.p ? {photo:data.p} : {}), deck: {
      name: data.n, format: data.f, cards, ...(data.s ? {summary:data.s} : {}),
      bracket: data.b === undefined ? undefined : { level: data.b, partial: false }
    }
  };
}
