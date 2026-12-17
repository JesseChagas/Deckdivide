import {readSharedSummary,showSharedAvatar} from './shared-summary.mjs';
import { cardPreviews } from './card-preview.mjs';
import { decodePayload, encodePayload, expandDeck } from './deck-link-codec.mjs';
import { mountDeckComparison } from './deck-compare.mjs';

const english = document.documentElement.lang.startsWith('en');
const messages = {
  'Estimativa automática':'Automatic estimate',
  'Análise de Commander':'Commander analysis',
  'Aguardando dados da análise do deck.':'Waiting for deck analysis data.',
  'Turno de vitória estimado':'Estimated winning turn',
  'Mana rápida':'Fast mana',
  'Tutores':'Tutors',
  'Combos conhecidos':'Known combos',
  'Os indicadores detalhados estão disponíveis nos links novos.':'Detailed indicators are available in newly shared links.',
  'Nenhum combo listado.':'No combos listed.',
  'Complete o deck e defina um comandante para calcular o bracket.':'Complete the deck and set a commander to calculate the bracket.',
  'Cartas':'Cards',
  'Cartas distintas':'Unique cards',
  'Terrenos':'Lands',
  'Valor de mana médio':'Average mana value',
  'Curva de mana':'Mana curve',
  'Tipos de carta':'Card types',
  'Batalhas':'Battles',
  'Criaturas':'Creatures',
  'Feitiços':'Sorceries',
  'Mágicas instantâneas':'Instants',
  'Artefatos':'Artifacts',
  'Encantamentos':'Enchantments',
  'Outros':'Other',
  'Exibição':'Exhibition',
  'Batalha de resistência':'Battlecruiser',
  'Confronto':'Clash',
  'Alto poder':'High-Power',
  'Sem restrições':'Unlimited',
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
  'estimativa': 'estimate'
};
const t = text => english ? messages[text] || text : text;
const $ = id => document.getElementById(id);
const previews = cardPreviews({ translate: t });
let current, previewRequest = 0;
const compareHost=document.createElement('section');
compareHost.id='comparar';
compareHost.className='shell deck-compare';
compareHost.hidden=true;
$('received').after(compareHost);
const openComparison=mountDeckComparison(compareHost);
const compareShared=document.createElement('button');
compareShared.type='button';
compareShared.hidden=true;
compareShared.textContent=english?'Compare this deck':'Comparar este deck';
$('copy-list').after(compareShared);

function element(tag,text) {
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  return node;
}

function metrics(host,values) {
  host.replaceChildren();
  for(const [label,value] of values){
    const item=element('div');
    item.append(element('dt',t(label)),element('dd',value));
    host.append(item);
  }
}

function renderSummary(deck) {
  const total=deck.cards.reduce((sum,card)=>sum+card.quantity,0);
  const commanders=deck.cards.filter(card=>card.commander===true).slice(0,2).map(card=>card.name);
  const parts=[total+t(' cartas'),t(deck.format||'Livre (sem validação)')];
  $('received-count').textContent=parts.join(' • ');
  if(commanders.length){
    const line=element('span',t('Comandantes')+' · '+commanders.join(' · '));
    line.className='received-commanders';
    $('received-count').append(line);
  }
  const summary=readSharedSummary(deck.summary,deck.cards);
  renderBracket(deck,total,commanders,summary);
  renderStatistics(deck,total,commanders,summary);
}

function renderBracket(deck,total,commanders,summary){
  const section=$('received-bracket');
  const isCommander=deck.format==='Commander';
  section.hidden=!isCommander;
  if(!isCommander)return;
  const level=deck.bracket?.level;
  const valid=total===100&&commanders.length&&deck.bracket?.partial!==true
    &&Number.isInteger(level)&&level>=1&&level<=5;
  const names=['','Exibição','Batalha de resistência','Confronto','Alto poder','Sem restrições'];
  $('received-bracket-rank').textContent=valid?`Bracket ${level} · ${t(names[level])}`:t('Análise de Commander');
  $('received-bracket-note').textContent=valid?t('Estimativa automática'):
    total===100&&commanders.length?t('Aguardando dados da análise do deck.'):t('Complete o deck e defina um comandante para calcular o bracket.');
  const turn=$('received-bracket-turn');
  turn.replaceChildren();
  if(valid&&summary?.win){
    turn.append(element('strong',summary.win.join('–')),element('small',t('Turno de vitória estimado')));
  }
  const counters=$('received-bracket-counters');
  const body=$('received-bracket-body');
  body.replaceChildren();
  $('received-bracket-details').open=false;
  const labels=['Game Changers','Mana rápida','Tutores','Combos conhecidos'];
  counters.hidden=!summary;
  if(!summary){
    body.append(element('p',t('Os indicadores detalhados estão disponíveis nos links novos.')));
    return;
  }
  metrics(counters,[...summary.indicators.map((names,i)=>[labels[i],names.length]),[labels[3],summary.comboCount]]);
  const lists=[...summary.indicators,summary.combos.map(cards=>cards.join(' + '))];
  for(const [index,items] of lists.entries()){
    const panel=element('section');
    panel.append(element('h4',t(labels[index])));
    if(items.length){
      const list=element('ul');
      for(const item of items)list.append(element('li',item));
      panel.append(list);
    }else panel.append(element('p',index===3?t('Nenhum combo listado.'):'—'));
    body.append(panel);
  }
}

function renderStatistics(deck,total,commanders,summary){
  const body=$('received-statistics-body');
  body.replaceChildren();
  const list=element('dl');
  list.className='received-metrics';
  const values=[['Cartas',total],['Cartas distintas',new Set(deck.cards.map(card=>card.name)).size]];
  if(commanders.length)values.push(['Comandantes',commanders.length]);
  if(summary?.lands!=null)values.push(['Terrenos',summary.lands]);
  if(summary?.average!=null)values.push(['Valor de mana médio',new Intl.NumberFormat(english?'en-US':'pt-BR').format(summary.average)]);
  metrics(list,values);
  body.append(list);
  if(summary?.curve.some(Boolean)){
    const chart=element('div');
    chart.className='received-mana-chart';
    const max=Math.max(...summary.curve);
    for(const [mana,count] of summary.curve.entries()){
      const column=element('div');
      const bar=element('span');
      bar.style.height=(count/max*64)+'px';
      column.append(element('strong',count),bar,element('small',mana===7?'7+':mana));
      chart.append(column);
    }
    body.append(element('h4',t('Curva de mana')),chart);
  }
  if(summary&&Object.keys(summary.types).length){
    const types=element('dl');
    types.className='received-metrics';
    metrics(types,Object.entries(summary.types));
    body.append(element('h4',t('Tipos de carta')),types);
  }
}

async function decode(payload) {
  const raw = await decodePayload(payload);
  const data = await expandDeck(raw);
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
  return { ...data, appPayload: raw.v === 1 ? payload : await legacyPayload(data, payload) };
}

async function legacyPayload(data, fallback) {
  // The Android deep link also works on versions that predate the compact URL.
  const cards = data.deck.cards.map(({ name, quantity, ...optional }) => ({
    name, quantity, ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value))
  }));
  return encodePayload({ ...data, deck: { ...data.deck, cards } }).catch(() => fallback);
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
  compareShared.hidden = true;
  $('received').hidden = false;
  $('received-status').textContent = t('Preparando a prévia…');
  for (const button of ['open-deck','copy-list','received-details','show-statistics','received-statistics','received-bracket','received-author']) $(button).hidden=true;
  $('show-statistics').setAttribute('aria-expanded','false');
  for (const field of ['received-name', 'received-by', 'received-count']) $(field).textContent = '';
  try {
    const { by, photo, deck, appPayload } = await decode(payload);
    if (request !== previewRequest) return;
    current = deck;
    compareShared.hidden = false;
    compareShared.onclick=()=>openComparison(payload);
    $('received-title').textContent = t('Deck compartilhado');
    $('received-by').textContent = t('Compartilhado por ') + (by || t('Visitante'));
    showSharedAvatar($('received-avatar'),photo,by||t('Visitante'));
    $('received-author').hidden=false;
    $('received-name').textContent = deck.name;
    renderSummary(deck);
    renderCards(deck.cards);
    $('open-deck').href = 'deckdivide://shared#' + appPayload;
    for (const button of ['open-deck', 'copy-list', 'received-details','show-statistics']) $(button).hidden = false;
    $('received-status').textContent = '';
  } catch {
    if (request !== previewRequest) return;
    $('received-title').textContent = t('Não foi possível abrir este deck');
    $('received-status').textContent = t('O link está incompleto, inválido ou não é compatível com este navegador.');
  }
  if (scroll) $('received').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}

$('show-statistics').onclick=()=>{
  const panel=$('received-statistics');
  panel.hidden=!panel.hidden;
  $('show-statistics').setAttribute('aria-expanded',String(!panel.hidden));
  if(!panel.hidden){
    $('received-statistics-title').focus({preventScroll:true});
    panel.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
};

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
  else if(hash==='#comparar')openComparison();
}
window.addEventListener('hashchange', () => viewHash(true));
viewHash(false);

function preserveSharedLink(){for(const link of document.querySelectorAll('[data-language]')){const target=link.dataset.language==='en'?'en.html':'./';link.href=target+location.search+location.hash;}}
preserveSharedLink();window.addEventListener('hashchange',preserveSharedLink);
