import { cardPreviews } from './card-preview.mjs';

const english = document.documentElement.lang.startsWith('en');
const messages = {
  'Preparando a prévia…': 'Preparing the preview…',
  'Deck compartilhado': 'Shared deck',
  'Compartilhado por ': 'Shared by ',
  'Visitante': 'Guest',
  ' cartas': ' cards',
  'Não foi possível abrir este deck': 'Unable to open this deck',
  'O link está incompleto, inválido ou não é compatível com este navegador.': 'The link is incomplete, invalid, or unsupported by this browser.',
  'Lista copiada.': 'List copied.',
  'Não foi possível copiar. Abra o deck no app para copiar a lista.': 'Unable to copy. Open the deck in the app to copy the list.',
  'Link curto copiado.': 'Short link copied.',
  'Abrir imagem de ': 'Open image of ',
  'Fechar imagem': 'Close image',
  'Carregando imagem do Scryfall…': 'Loading image from Scryfall…',
  'Imagem indisponível no Scryfall.': 'Image unavailable on Scryfall.',
  'Comandantes': 'Commanders',
  'Livre (sem validação)': 'Freeform (no validation)',
  'estimativa': 'estimate',
  'estimativa parcial': 'partial estimate'
};
const t = text => english ? messages[text] || text : text;
const $ = id => document.getElementById(id);
const previews = cardPreviews({ translate: t });
let current, previewRequest = 0;

function renderSummary(deck) {
  const parts = [deck.cards.reduce((sum, card) => sum + card.quantity, 0) + t(' cartas')];
  if (typeof deck.format === 'string' && deck.format.length <= 60) parts.push(t(deck.format));
  const bracket = deck.bracket;
  if (deck.format === 'Commander' && Number.isInteger(bracket?.level) && bracket.level >= 1 && bracket.level <= 5) {
    parts.push(`Bracket ${bracket.level} (${t(bracket.partial === true ? 'estimativa parcial' : 'estimativa')})`);
  }
  $('received-count').textContent = parts.join(' • ');
  const commanders = deck.cards.filter(card => card.commander === true).slice(0, 2).map(card => card.name);
  if (commanders.length) {
    const row = document.createElement('span');
    row.className = 'received-commanders';
    row.textContent = t('Comandantes') + ': ' + commanders.join(' · ');
    $('received-count').append(document.createTextNode(' '), row);
  }
}

async function decode(payload) {
  if (!/^[a-zA-Z0-9_-]{1,119980}$/.test(payload)) throw Error('invalid');
  const bytes = Uint8Array.from(atob(payload.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > 200000) throw Error('invalid');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const data = JSON.parse(await new Blob(chunks).text());
  const { v, by, deck } = data;
  if (v !== 1 || typeof by !== 'string' || by.length > 120 || typeof deck?.name !== 'string'
      || !deck.name.trim() || deck.name.length > 120 || !Array.isArray(deck.cards)
      || !deck.cards.length || deck.cards.length > 1000) throw Error('invalid');
  for (const card of deck.cards) {
    if (typeof card?.name !== 'string' || !card.name.trim() || card.name.length > 250
        || !Number.isSafeInteger(card.quantity) || card.quantity < 1 || card.quantity > 10000
        || card.edition != null && (typeof card.edition !== 'string' || card.edition.length > 180)) {
      throw Error('invalid');
    }
  }
  return data;
}

function renderCards(cards) {
  const rows = document.createDocumentFragment();
  for (const card of cards) {
    const row = document.createElement('li');
    const description = document.createElement('div');
    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'card-preview-button';
    label.textContent = card.name;
    label.setAttribute('aria-label', t('Abrir imagem de ') + card.name);
    const edition = document.createElement('small');
    edition.textContent = card.edition || '';
    edition.hidden = !card.edition;
    const quantity = document.createElement('strong');
    quantity.textContent = card.quantity + '×';
    description.append(label, edition);
    row.append(description, quantity);
    previews.attach(label, card, row);
    rows.append(row);
  }
  $('received-cards').replaceChildren(rows);
}

async function show(payload, scroll) {
  const request = ++previewRequest;
  previews.hide();
  current = null;
  $('received').hidden = false;
  $('received-status').textContent = t('Preparando a prévia…');
  for (const button of ['open-deck', 'copy-list', 'received-details']) $(button).hidden = true;
  for (const field of ['received-name', 'received-by', 'received-count']) $(field).textContent = '';
  try {
    const { by, deck } = await decode(payload);
    if (request !== previewRequest) return;
    current = deck;
    $('received-title').textContent = t('Deck compartilhado');
    $('received-by').textContent = t('Compartilhado por ') + (by || t('Visitante'));
    $('received-name').textContent = deck.name;
    renderSummary(deck);
    renderCards(deck.cards);
    $('open-deck').href = 'deckdivide://shared#' + payload;
    for (const button of ['open-deck', 'copy-list', 'received-details']) $(button).hidden = false;
    $('received-status').textContent = '';
  } catch {
    if (request !== previewRequest) return;
    $('received-title').textContent = t('Não foi possível abrir este deck');
    $('received-status').textContent = t('O link está incompleto, inválido ou não é compatível com este navegador.');
  }
  if (scroll) $('received').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}

$('copy-list').onclick = async () => {
  if (!current) return;
  try {
    await navigator.clipboard.writeText(current.cards.map(card => card.quantity + ' ' + card.name).join('\n'));
    $('received-status').textContent = t('Lista copiada.');
  } catch {
    $('received-status').textContent = t('Não foi possível copiar. Abra o deck no app para copiar a lista.');
  }
};
function viewHash(scroll) {
  const hash = location.hash;
  if (hash.startsWith('#deck=')) show(hash.slice(6), scroll);
}
window.addEventListener('hashchange', () => viewHash(true));
viewHash(false);

function preserveSharedLink(){for(const link of document.querySelectorAll('[data-language]')){const target=link.dataset.language==='en'?'en.html':'./';link.href=target+location.search+location.hash;}}
preserveSharedLink();window.addEventListener('hashchange',preserveSharedLink);
