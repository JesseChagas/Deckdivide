const typeNames=['Planeswalkers','Batalhas','Criaturas','Feitiços','Mágicas instantâneas','Artefatos','Encantamentos','Terrenos','Tokens','Outros'];

export function sharingSummary(analysis, cards, typeOf) {
  const indexByName = new Map(cards.map((card,index)=>[card.name,index]));
  const indices=names=>names.map(name=>indexByName.get(name)).filter(Number.isInteger);
  return {
    l:analysis.lands,
    m:analysis.average===null ? null : Math.round(analysis.average*100)/100,
    c:analysis.curve,
    g:cards.map(card=>typeNames.indexOf(typeOf(card))+1),
    a:[indices(analysis.gameChangers),indices(analysis.fastMana),indices(analysis.tutors)],
    p:analysis.comboDetails.slice(0,30).map(combo=>indices(combo.names)).filter(combo=>combo.length>1),
    n:analysis.comboDetails.length,
    w:analysis.winTurn?[analysis.winTurn.from,analysis.winTurn.to]:null
  };
}

export function sharedPhoto(value) {
  if(typeof value!=='string'||value.length>1800)return '';
  if(/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return value;
  try{
    const url=new URL(value);
    if(url.protocol==='https:' && url.hostname==='lh3.googleusercontent.com' && !url.port
       && !url.username && !url.password)return url.href;
  }catch{}
  return '';
}

export function readSharedSummary(value, cards) {
  if(!value||typeof value!=='object')return null;
  const amount=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000;
  const validIndex=i=>Number.isInteger(i)&&i>=0&&i<cards.length;
  const names=indices=>Array.isArray(indices)?indices.slice(0,100).filter(validIndex).map(i=>cards[i].name):[];
  const group=i=>Number.isInteger(i)&&i>0&&i<=typeNames.length?typeNames[i-1]:'Outros';
  const groups=Array.isArray(value.g)&&value.g.length===cards.length?value.g.map(group):[];
  const types={};
  groups.forEach((name,i)=>{types[name]=(types[name]||0)+cards[i].quantity;});
  const curve=Array.isArray(value.c)&&value.c.length===8&&value.c.every(amount)?value.c:[];
  const win=Array.isArray(value.w)&&value.w.length===2&&value.w.every(amount)&&value.w[0]>0&&value.w[0]<=value.w[1]&&value.w[1]<=100?value.w:null;
  return {
    groups,types,curve,win,
    lands:amount(value.l)?value.l:null,
    average:Number.isFinite(value.m)&&value.m>=0&&value.m<=100?value.m:null,
    indicators:[0,1,2].map(index=>names(Array.isArray(value.a)?value.a[index]:null)),
    combos:Array.isArray(value.p)?value.p.slice(0,30).map(names).filter(combo=>combo.length>1):[],
    comboCount:amount(value.n)?value.n:0
  };
}

export function showSharedAvatar(node, photo, by) {
  const image=node.querySelector('img');
  const fallback=node.querySelector('span');
  const source=sharedPhoto(photo);
  fallback.textContent=by.trim().slice(0,1).toUpperCase()||'?';
  image.hidden=true;
  fallback.hidden=false;
  image.onload=()=>{image.hidden=false;fallback.hidden=true;};
  image.onerror=()=>{image.hidden=true;fallback.hidden=false;};
  if(!source)image.removeAttribute('src');
  else if(image.getAttribute('src')===source&&image.complete&&image.naturalWidth)image.onload();
  else image.src=source;
}
