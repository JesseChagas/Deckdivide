import {decodePayload,encodePayload,expandDeck} from './deck-link-codec.mjs';

const english=document.documentElement.lang.startsWith('en');
const t=(pt,en)=>english?en:pt;
const lang=english?'en-US':'pt-BR';
const normalize=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const zoneLabel=t('Zona de comando','Command zone');
const title=t('Comparar decks','Compare decks');

function node(tag,label){
 const result=document.createElement(tag);
 if(label!==undefined)result.textContent=label;
 return result;
}

function button(label,action){
 const result=node('button',label);
 result.type='button';
 result.onclick=action;
 return result;
}

function fromText(value,name,format){
 const cards=[];
 const lines=value.split(/\r?\n/);
 let commander=false;
 for(const [index,line] of lines.entries()){
  const text=line.trim();
  if(!text||text.startsWith('//'))continue;
  const heading=normalize(text);
  if(['commander','commanders','comandante','comandantes','command zone','zona de comando'].includes(heading)){commander=true;continue;}
  if(['deck','main deck','mainboard','lista principal','grimorio'].includes(heading)){commander=false;continue;}
  const parts=text.split('|').map(p=>p.trim());
  const row=parts[0].match(/^(\d+)(?:\s*[x×])?\s+(.+)$/iu);
  const quantity=Number(row?.[1]),cardName=row?.[2].trim();
  if(!cardName||cardName.length>250||parts.length>4||!Number.isSafeInteger(quantity)||quantity<1||quantity>10000||commander&&quantity!==1){
   throw Error(t(`Revise a linha ${index+1}. Use quantidade e nome, por exemplo 2 Planície.`,`Check line ${index+1}. Use quantity and name, such as 2 Plains.`));
  }
  const [,edition='',language='',condition='']=parts;
  cards.push({name:cardName,quantity,commander,edition,language,condition});
 }
 if(!cards.length||cards.length>1000||cards.filter(card=>card.commander).length>2){
  throw Error(t('Use de 1 a 1.000 linhas de cartas e até dois comandantes.','Enter 1 to 1,000 card lines and up to two commanders.'));
 }
 const commanderFormat=cards.some(card=>card.commander)&&(!format||format==='Livre (sem validação)');
 return {name,format:commanderFormat?'Commander':format||'Livre (sem validação)',cards};
}

async function readDeck(value,name){
 const input=value.trim();
 const link=input.match(/(?:^|\s)(?:https?:\/\/[^\s#]+#deck=|deckdivide:\/\/shared#|#deck=)([A-Za-z0-9_-]+)\s*$/i);
 if(link){
  try{
   const {deck}=await expandDeck(await decodePayload(link[1]));
   if(typeof deck?.name!=='string'||!Array.isArray(deck.cards)||!deck.cards.length||deck.cards.length>1000
      ||deck.cards.some(card=>typeof card?.name!=='string'||!card.name.trim()||card.name.length>250
                           ||!Number.isSafeInteger(card.quantity)||card.quantity<1||card.quantity>10000))throw Error();
   return deck;
  }catch{throw Error(t('O link do Deckdivide está incompleto ou inválido.','The Deckdivide link is incomplete or invalid.'));}
 }
 return fromText(input,name);
}

function compare(base,reference){
 const counts=new Map();
 for(const [deck,sign] of [[base,-1],[reference,1]]){
  for(const card of deck.cards){
   const inCommand=card.commander===true;
   for(const [commander,quantity] of [[false,card.quantity-Number(inCommand)],[true,Number(inCommand)]]){
    if(!quantity)continue;
    const key=Number(commander)+'|'+normalize(card.name);
    const row=counts.get(key)||{name:card.name,commander,delta:0};
    row.delta+=quantity*sign;
    counts.set(key,row);
   }
  }
 }
 return [...counts.values()].filter(row=>row.delta).sort((a,b)=>a.name.localeCompare(b.name,lang));
}

function listText(cards,headings){
 const main=[],commanders=[];
 for(const card of cards){
  const fields=[card.quantity+' '+card.name,card.edition||'',card.language||'',card.condition||''];
  while(fields.length>1&&!fields.at(-1))fields.pop();
  if(!headings||card.commander!==true)main.push(fields.join(' | '));
  else{
   commanders.push(fields.join(' | ').replace(/^\d+ /,'1 '));
   if(card.quantity>1)main.push(fields.join(' | ').replace(/^\d+ /,String(card.quantity-1)+' '));
  }
 }
 return commanders.length?[t('Comandantes','Commanders'),...commanders,'','Deck',...main].join('\n'):main.join('\n');
}

export function mountDeckComparison(host){
 const screenTitle=node('h2',title);
 screenTitle.tabIndex=-1;
 const instructions=node('p',t('Cole um link do Deckdivide ou uma lista com quantidade e nome em cada linha. Para marcar os comandantes em uma lista, use os títulos “Comandantes” e “Deck”.','Paste a Deckdivide link or a list with quantity and name on each line. To mark commanders in a list, use the “Commanders” and “Deck” headings.'));
 const form=node('form');
 const fields=node('div');
 fields.className='compare-columns';
 const input=(id,label)=>{
  const panel=node('div'),labelEl=node('label',label),area=node('textarea');
  labelEl.htmlFor=area.id=id;
  area.required=true;
  area.maxLength=150000;
  area.rows=6;
  area.placeholder='1 Sol Ring\n8 Mountain';
  panel.append(labelEl,area);
  fields.append(panel);
  return area;
 };
 const baseLabel=t('Deck atual','Current deck'),referenceLabel=t('Deck de referência','Reference deck');
 const baseInput=input('compare-base',baseLabel),referenceInput=input('compare-reference',referenceLabel);
 const actions=node('div');
 actions.className='actions';
 const submit=node('button',title);
 submit.className='primary';
 const swap=button(t('Inverter decks','Swap decks'),()=>{
  [baseInput.value,referenceInput.value]=[referenceInput.value,baseInput.value];
  clearResults();
  if(form.checkValidity())form.requestSubmit();
 });
 actions.append(submit,swap);
 const status=node('p');
 status.setAttribute('role','status');
 status.className='compare-status small';
 form.append(fields,actions,status);
 const results=node('div');
 results.hidden=true;
 host.append(screenTitle,instructions,form,results);
 let revision=0;
 function clearResults(){
  revision++;
  results.hidden=true;
  results.replaceChildren();
  status.textContent='';
  submit.disabled=false;
 }
 form.oninput=clearResults;
 async function copy(value,output){
  try{await navigator.clipboard.writeText(value);output.textContent=t('Copiado.','Copied.');}
  catch{output.textContent=t('Não foi possível copiar.','Unable to copy.');}
 }
 form.onsubmit=async event=>{
  event.preventDefault();
  clearResults();
  const request=revision;
  submit.disabled=true;
  status.textContent=t('Preparando comparação…','Preparing comparison…');
  async function read(field,label){
   try{return await readDeck(field.value,label);}
   catch(error){throw Error(label+' — '+error.message);}
  }
  try{
   const [base,reference]=await Promise.all([read(baseInput,baseLabel),read(referenceInput,referenceLabel)]);
   if(request!==revision)return;
   const differences=compare(base,reference);
   status.textContent='';
   renderResults(base,reference,differences);
  }catch(error){if(request===revision)status.textContent=error.message;}
  finally{if(request===revision)submit.disabled=false;}
 };
 function renderResults(base,reference,differences){
  const columns=node('div');
  columns.className='compare-columns';
  const report=[base.name+' → '+reference.name];
  for(const [label,sign] of [[t('Adicionar','Add'),1],[t('Remover','Remove'),-1]]){
   const changes=differences.filter(row=>Math.sign(row.delta)===sign);
   const panel=node('section'),list=node('ul');
   panel.className=sign>0?'compare-add':'compare-remove';
   panel.append(node('h3',label+' · '+changes.reduce((n,row)=>n+Math.abs(row.delta),0)));
   if(!changes.length)panel.append(node('p',t('Nenhuma carta.','No cards.')));
   else report.push('',label);
   for(const row of changes){
    const count=(sign>0?'+':'−')+Math.abs(row.delta);
    const item=node('li'),description=node('span',row.name);
    if(row.commander)description.append(node('small',zoneLabel));
    item.append(node('strong',count),description);
    list.append(item);
    report.push(count+' '+row.name+(row.commander?' ('+zoneLabel+')':''));
   }
   panel.append(list);
   columns.append(panel);
  }
  const feedback=node('p');
  feedback.className='compare-status small';
  feedback.setAttribute('role','status');
  const heading=node('h3',base.name+' → '+reference.name);
  heading.tabIndex=-1;
  results.append(heading,columns);
  if(differences.length)results.append(button(t('Copiar diferenças','Copy differences'),()=>copy(report.join('\n'),feedback)));
  const draft=node('details'),summary=node('summary',t('Editar rascunho da lista de referência','Edit reference list draft'));
  const label=node('label',t('Lista para importar','List to import'));
  const editor=node('textarea');
  label.htmlFor=editor.id='compare-draft';
  editor.rows=8;
  editor.maxLength=150000;
  editor.value=listText(reference.cards,true);
  const draftActions=node('div');
  draftActions.className='actions';
  async function edited(action){
   try{await action(fromText(editor.value,reference.name,reference.format));}
   catch(error){feedback.textContent=error.message;}
  }
  draftActions.append(
   button(t('Copiar lista','Copy list'),()=>edited(deck=>copy(listText(deck.cards,false),feedback))),
   button(t('Abrir rascunho no Deckdivide','Open draft in Deckdivide'),()=>edited(async deck=>{
    const identity=card=>[card.name,card.edition,card.language,card.condition].map(text=>normalize(text||'')).join('|');
    const originalPrintings=new Map(reference.cards.map(card=>[identity(card),card]));
    deck.cards=deck.cards.map(card=>{
     const printing=originalPrintings.get(identity(card));
     return printing?{code:printing.code,imageId:printing.imageId,...card}:card;
    });
    const payload=await encodePayload({v:1,by:'',deck});
    location.href='deckdivide://shared#'+payload;
   }))
  );
  draft.append(summary,label,editor,draftActions);
  results.append(draft,feedback);
  results.hidden=false;
  heading.focus({preventScroll:true});
 }
 return payload=>{
  if(payload){baseInput.value='#deck='+payload;clearResults();}
  host.hidden=false;
  host.scrollIntoView();
  screenTitle.focus({preventScroll:true});
 };
}
