const TEXT = new TextEncoder();
const UTF8 = new TextDecoder('utf-8', { fatal: true });
const FORMATS = [
  'Commander','Livre (sem validação)','Limited (Draft)','Pauper EDH','Brawl',
  'Historic Brawl','Modern','Standard','Legacy','Vintage','Pioneer','Pauper','Historic','Explorer'
];

const QTY = 1, SET = 2, EDITION = 4, LANGUAGE = 8, CONDITION = 16, IMAGE = 32, COMMANDER = 64, CATALOG_EDITION = 128;
const UNKNOWN_NAME = 65535;

function base64Bytes(code) {
  return Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
}

export function writeDeckBinary({a:author,n:title,f:format,b:bracket,m:commanders,c:rows}) {
  const data=[];
  const byte = value => data.push(value);
  const word = value => { byte(value & 255); byte(value >>> 8); };
  const number = value => {
    while(value>=128){byte((value&127)|128);value>>>=7;}
    byte(value);
  };
  const string = value => {
    const bytes=TEXT.encode(value);
    number(bytes.length);
    for(const b of bytes)byte(b);
  };

  const formatIndex=FORMATS.indexOf(format);
  byte((Number.isInteger(bracket) ? bracket : 0) | ((formatIndex+1) << 3));
  if(formatIndex<0)string(format);
  string(author);
  string(title);
  number(rows.length);

  // Keeping the name IDs together leaves the compression stream free of row punctuation.
  for(const [name] of rows) {
    word(typeof name==='number'?name:UNKNOWN_NAME);
  }
  const flagsByRow=rows.map(([,qty=0,set='',edition=0,language=0,condition=0,image=0], index)=>
    (qty?QTY:0)|(set!==''?SET:0)|(typeof edition==='string'&&edition?EDITION:0)
    |(language?LANGUAGE:0)|(condition?CONDITION:0)|(image?IMAGE:0)
    |(commanders.includes(index)?COMMANDER:0)|(edition===1?CATALOG_EDITION:0)
  );
  // Most rows only need a name, a catalog printing, or a quantity.
  const simple=[0,SET|CATALOG_EDITION,QTY];
  const forms=flagsByRow.map(flags=>{const match=simple.indexOf(flags);return match<0?3:match;});
  for(let index=0;index<forms.length;index+=4){
    byte(forms[index]|((forms[index+1]||0)<<2)|((forms[index+2]||0)<<4)|((forms[index+3]||0)<<6));
  }
  for(let index=0;index<rows.length;index++){
    const [name,qty=0,set='',edition=0,language=0,condition=0,image=0]=rows[index];
    const flags=flagsByRow[index];
    if(forms[index]===3)byte(flags);
    if(typeof name==='string')string(name);
    if(flags&QTY)number(qty);
    if(flags&SET){
      number(typeof set==='number'?set+1:0);
      if(typeof set==='string')string(set);
    }
    if(flags&EDITION)string(edition);
    if(flags&LANGUAGE)string(language);
    if(flags&CONDITION)string(condition);
    if(flags&IMAGE)for(const b of base64Bytes(image))byte(b);
  }
  return Uint8Array.from(data);
}

export function readDeckBinary(data) {
  let cursor=0;
  function bytes(length){
    if(length>data.length-cursor)throw Error('invalid');
    const value=data.subarray(cursor,cursor+length);
    cursor+=length;
    return value;
  }
  function byte(){
    if(cursor>=data.length)throw Error('invalid');
    return data[cursor++];
  }
  function word(){return byte()|byte()<<8;}
  function number(){
    let value=0;
    for(let shift=0;shift<=14;shift+=7){
      const b=byte();
      value|=(b&127)<<shift;
      if(!(b&128))return value;
    }
    throw Error('invalid');
  }
  function string(max){
    const length=number();
    if(length>max*4)throw Error('invalid');
    const value=UTF8.decode(bytes(length));
    if(value.length>max)throw Error('invalid');
    return value;
  }
  const header=byte(), rank=header&7, formatIndex=header>>>3;
  if(rank>5||formatIndex>FORMATS.length)throw Error('invalid');
  const format=formatIndex?FORMATS[formatIndex-1]:string(60);
  const author=string(120), title=string(120), count=number();
  if(count<1||count>1000)throw Error('invalid');
  const names=Array.from({length:count},word), commanders=[], rows=[];
  const packedForms=bytes(Math.ceil(count/4)), simple=[0,SET|CATALOG_EDITION,QTY];
  for(let index=0;index<count;index++){
    const form=packedForms[index>>2]>>((index&3)*2)&3;
    const flags=form===3?byte():simple[form];
    const name=names[index]===UNKNOWN_NAME?string(250):names[index];
    const qty=flags&QTY?number():0;
    if((flags&QTY)&&(qty<2||qty>10000))throw Error('invalid');
    let set='';
    if(flags&SET){const key=number();set=key?key-1:string(30);}
    if((flags&CATALOG_EDITION)&&((flags&EDITION)||typeof set!=='number'))throw Error('invalid');
    const edition=flags&CATALOG_EDITION?1:flags&EDITION?string(180):0;
    const language=flags&LANGUAGE?string(30):0;
    const condition=flags&CONDITION?string(30):0;
    let image=0;
    if(flags&IMAGE){
      image=btoa(String.fromCharCode(...bytes(16))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    }
    if(flags&COMMANDER){
      if(commanders.length===2)throw Error('invalid');
      commanders.push(index);
    }
    rows.push([name,qty,set,edition,language,condition,image]);
  }
  if(cursor!==data.length)throw Error('invalid');
  return {v:3,a:author,n:title,f:format,b:rank||undefined,m:commanders,c:rows};
}
