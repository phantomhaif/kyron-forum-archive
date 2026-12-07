'use strict';
const main=document.getElementById('main');
const number=n=>n.toLocaleString('ru-RU');
const normalized=s=>s.toLocaleLowerCase('ru').replaceAll('ё','е');
let catalog, topics, revision=0, searchText='', filter='', groupCache=new Map();
let searchMode='titles', bodyQuery='', searchCache=new Map();
function el(tag,txt='',cls=''){
  const node=document.createElement(tag);
  if(txt)node.textContent=txt;
  if(cls)node.className=cls;
  return node;
}
function link(txt,url,cls=''){
  const a=el('a',txt,cls);a.href=url;return a;
}
async function checked(url){
  const r=await fetch(url);if(!r.ok)throw Error(String(r.status));return r;
}
function listPage(){
  document.title='Технический форум Kyron Clan — архив';
  main.replaceChildren(el('h1','Технический форум'),el('p',number(topics.size)+' тем · '+number(catalog.topics.reduce((n,t)=>n+t[4],0))+' сообщений','meta'));
  const guides=el('section','','repair-documents-home');
  guides.append(el('h2','Руководства по ремонту'));
  guides.append(el('p','Быстрый доступ к сохранённым инструкциям для ремонта Kyron.'));
  const cards=el('div','','repair-guides');
  const release='https://github.com/phantomhaif/kyron-forum-archive/releases/download/repair-documents-2026-11/';
  for(const item of [
    ['АКПП DSI6 (M78)','16 страниц · 2 МБ','manual-m78.html',release+'DSI6.M78.pdf','#t/25193/11/900000001'],
    ['Руководство по ремонту Kyron','461 страница · 398 МБ','manual-repair.html',release+'Kyron.pdf','#t/22/1/900000002']
  ]){
    const card=el('article','','repair-guide'),title=el('h3',item[0]),meta=el('p',item[1],'meta'),actions=el('p');
    actions.append(link('Открыть просмотрщик',item[2]),document.createTextNode(' · '),link('Скачать PDF',item[3]),document.createTextNode(' · '),link('Тема форума',item[4]));
    card.append(title,meta,actions);cards.append(card);
  }
  guides.append(cards);
  const controls=el('div','','controls'),query=el('input'),forum=el('select'),mode=el('select'),out=el('div');
  query.type='search';query.placeholder='Например, раздатка или D20DT';query.value=searchMode==='titles'?searchText:bodyQuery;
  mode.append(new Option('В названиях тем','titles'),new Option('В тексте сообщений','body'));mode.value=searchMode;
  forum.append(new Option('Все разделы',''));
  const names=Object.entries(catalog.forums).sort((a,b)=>a[1].localeCompare(b[1],'ru'));
  const parents=new Set(catalog.topics.map(t=>String(t[2])));
  for(const [id,title] of names)if(parents.has(id))forum.append(new Option(title,id));
  forum.value=filter;
  for(const [title,node] of [['Поиск по форуму',query],['Где искать',mode],['Раздел',forum]]){
    const label=el('label',title);label.append(node);controls.append(label);
  }
  main.append(guides,controls,out);
  let searchVersion=0,timer;
  async function update(){
    const version=++searchVersion;
    clearTimeout(timer);filter=forum.value;
    if(searchMode==='body'){
      bodyQuery=query.value;out.replaceChildren();
      const terms=[...new Set(normalized(bodyQuery).match(/[а-яa-z0-9]{2,40}/g)||[])];
      if(!terms.length){out.append(el('p','Введите слово из сообщения, например «раздатка».'));return;}
      out.append(el('p','Ищем по страницам обсуждений…'));
      timer=setTimeout(async()=>{
        try{
          const results=await searchPages(terms);
          if(version!==searchVersion||!out.isConnected)return;
          const rows=[];let index=0;
          for(const t of catalog.topics){
            for(let pg=1;pg<=t[3];pg++,index++)if(results.has(index)&&(!filter||String(t[2])===filter))rows.push([t,pg]);
          }
          out.replaceChildren(el('p','Найдено страниц: '+number(rows.length),'meta'));
          const ul=el('ul','','topics');out.append(ul);let shown=0;
          const more=el('button','Показать ещё');
          const append=()=>{
            for(const [t,pg] of rows.slice(shown,shown+100)){
              const li=el('li');li.append(link(t[1]+' · стр. '+pg,'#t/'+t[0]+'/'+pg),el('span',catalog.forums[t[2]],'meta'));ul.append(li);
            }
            shown+=100;if(shown<rows.length)out.append(more);else more.remove();
          };
          more.onclick=append;append();
        }catch(e){if(version===searchVersion)out.replaceChildren(el('p','Не удалось загрузить поисковый индекс. Повторите поиск.'));}
      },230);return;
    }
    searchText=query.value;filter=forum.value;const q=normalized(searchText.trim());out.replaceChildren();
    for(const [id,title] of names){
      if(filter && filter!==id)continue;
      const rows=catalog.topics.filter(t=>String(t[2])===id && (!q||normalized(t[1]).includes(q)));
      if(!rows.length)continue;
      const box=el('details','','section'),head=el('summary',title+' '),ul=el('ul','','topics');
      head.append(el('span',' · '+number(rows.length)));box.append(head,ul);
      function fill(){
        if(ul.childElementCount)return;
        for(const t of rows){
          const li=el('li');li.append(link(t[1],'#t/'+t[0]+'/1'),el('span',number(t[4])+' сообщ.','meta'));ul.append(li);
        }
      }
      box.ontoggle=()=>{if(box.open)fill();};
      if(q||filter){box.open=true;fill();}out.append(box);
    }
    if(!out.childElementCount)out.append(el('p','Тем с таким названием не найдено.'));
  }
  mode.onchange=()=>{searchMode=mode.value;update();};
  query.oninput=update;forum.onchange=update;update();
}
async function searchPages(terms){
  const sets=await Promise.all(terms.map(async term=>{
    let bucket=0;for(const c of term)bucket=(31*bucket+c.charCodeAt(0))%256;
    if(!searchCache.has(bucket)){
      const r=await checked('search/'+bucket+'.bin');
      const shard=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
      if(searchCache.size>=24)searchCache.clear();searchCache.set(bucket,shard);
    }
    const shard=searchCache.get(bucket),entry=Object.hasOwn(shard,term)?shard[term]:'';
    const bytes=atob(entry),docs=new Set();let doc=0,shift=0,delta=0;
    for(let i=0;i<bytes.length;i++){
      const b=bytes.charCodeAt(i);delta+=(b&127)*(2**shift);
      if(b&128)shift+=7;else{doc+=delta;docs.add(doc);delta=0;shift=0;}
    }
    return docs;
  }));
  sets.sort((a,b)=>a.size-b.size);return new Set([...sets[0]].filter(i=>sets.every(s=>s.has(i))));
}
function nav(t,page){
  const bar=el('div','','nav');
  if(page>1)bar.append(link('← Назад','#t/'+t[0]+'/'+(page-1)));
  if(t[3]>1){
    const n=el('input'),btn=el('button','Перейти');n.type='number';n.min='1';n.max=String(t[3]);n.value=String(page);n.setAttribute('aria-label','Номер страницы');
    const go=()=>{if(n.reportValidity()&&Number.isInteger(Number(n.value)))location.hash='t/'+t[0]+'/'+n.value;};
    btn.onclick=go;n.onkeydown=e=>{if(e.key==='Enter')go();};bar.append(n,el('span','из '+number(t[3]),'meta'),btn);
  }
  if(page<t[3])bar.append(link('Дальше →','#t/'+t[0]+'/'+(page+1)));
  return bar;
}
function preparePictures(content){
  for(const image of content.querySelectorAll('img')){
    const original=image.src;
    const match=original.match(/^https:\/\/kyron-forum-media\.pages\.dev\/([a-f0-9]{2})\/([a-f0-9]{64})\.(jpg|png|webp|gif|bmp)$/);
    if(!match){
      if(/\/attachments\/[a-f0-9]{2}\/[a-f0-9]{64}\.(jpg|png|gif|webp|bmp)$/.test(original) && !image.closest('a')){
        const full=link('',original);full.title='Открыть оригинал изображения';image.replaceWith(full);full.append(image);
      }
      continue;
    }
    const preview='preview/'+match[1]+'/'+match[2]+'.webp';
    let outer=image.closest('a');
    if(!outer){
      outer=link('',original);outer.title='Открыть оригинал изображения';image.replaceWith(outer);outer.append(image);
    }else if(outer.href!==original){
      outer.after(document.createTextNode(' '),link('Открыть сохранённое изображение',original,'meta'));
    }
    if(match[3]==='gif'){
      image.onerror=()=>{image.onerror=null;image.src=preview;};
    }else{
      image.onerror=()=>{image.onerror=null;image.src=original;};image.src=preview;
    }
  }
}
async function route(){
  const current=++revision;
  try{
    if(!catalog){catalog=await (await checked('catalog.json')).json();topics=new Map(catalog.topics.map(t=>[t[0],t]));}
    if(current!==revision)return;
    const match=location.hash.match(/^#t\/(\d+)(?:\/(\d+))?(?:\/(\d+))?$/);
    if(!match){listPage();return;}
    const t=topics.get(Number(match[1]));if(!t)throw Error();
    const page=Math.max(1,Math.min(t[3],Number(match[2]||1))),key=t[0]+'-'+Math.floor((page-1)/10);
    main.replaceChildren(el('p','Открываем тему…'));
    if(!groupCache.has(key)){
      const r=await checked('t/'+key+'.bin'),stream=r.body.pipeThrough(new DecompressionStream('gzip'));
      if(groupCache.size>=6)groupCache.clear();groupCache.set(key,await new Response(stream).json());
    }
    if(current!==revision)return;
    const posts=groupCache.get(key)[page];if(!posts)throw Error();
    document.title=t[1]+' — Kyron Clan';
    const crumb=el('p','','crumb'),back=link(catalog.forums[t[2]]||'Каталог','#/');
    back.onclick=()=>{searchMode='titles';searchText='';filter=String(t[2]);};
    crumb.append(link('Все разделы','#/'),document.createTextNode(' / '),back);
    main.replaceChildren(crumb,el('h1',t[1]),link('Тема на исходном форуме',t[5],'meta'),nav(t,page));
    for(const [id,user,date,html] of posts){
      const article=el('article'),head=el('div','','byline'),content=el('div','','post');article.id='p'+id;
      head.append(el('strong',user||'Участник форума'));
      if(date){const d=new Date(date);head.append(el('span',Number.isFinite(+d)?d.toLocaleDateString('ru-RU',{dateStyle:'long',timeZone:'Europe/Moscow'}):date,'meta'));}
      head.append(link('#'+id,'#t/'+t[0]+'/'+page+'/'+id,'meta'));content.innerHTML=html;preparePictures(content);
      article.append(head,content);main.append(article);
    }
    if(!posts.length)main.append(el('p','В сохранённой версии этой страницы текст сообщений отсутствует.'));
    main.append(nav(t,page));if(match[3])document.getElementById('p'+match[3])?.scrollIntoView();else window.scrollTo(0,0);
  }catch(e){if(current===revision)main.replaceChildren(el('h1','Не удалось открыть страницу'),el('p','Обновите страницу или вернитесь в каталог.'),link('Открыть каталог','#/'));}
}
window.addEventListener('hashchange',route);route();
