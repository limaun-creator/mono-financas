function fcKey(t){
  return JSON.stringify([t.type,t.pay||'',normRule(t.sourceRow?.supplier||t.sourceRow?.detail||t.desc).replace(/\s+/g,'')]);
}
function fcActual(){
  return allTx().filter(t=>!extraordinary(t)&&!t.projected&&(!t.sourceBill||t.sourceRow?.count===1)&&t.amount>0&&['income','expense'].includes(t.type)&&!['INVESTIMENTOS'].includes(normRule(t.cat)));
}
function fcSuggestions(includeIgnored=false){
  let now=new Date().toLocaleDateString('sv-SE').slice(0,7),start=shift(now+'-01',-6).slice(0,7),g=new Map();
  for(let t of fcActual()){
    let m=t.date.slice(0,7);
    if(m<start||m>=now)continue;
    let k=fcKey(t);
    if(!g.has(k))g.set(k,[]);
    g.get(k).push(t)
  }
  return [...g].map(([key,ts])=>{
    let months={};
    for(let t of ts)months[t.date.slice(0,7)]=(months[t.date.slice(0,7)]||0)+t.amount;
    let a=Object.values(months),last=Object.keys(months).sort().pop();
    return {key,ts,months,last,amount:Math.round(a.reduce((s,v)=>s+v,0)/a.length*100)/100,name:ts[0].sourceRow?.supplier||ts[0].sourceRow?.detail||ts[0].desc,type:ts[0].type,cat:ts[0].cat,pay:ts[0].pay}
  }).filter(x=>Object.keys(x.months).length>=3&&x.last>=shift(now+'-01',-2).slice(0,7)&&!(data.forecastRules||[]).some(r=>r.key===x.key)&&(includeIgnored||(data.forecastIgnored||[]).every(r=>r.key!==x.key))).sort((a,b)=>b.amount-a.amount)
}
let fcCandidates=[],fcView='calendar';
function fcEdit(i,existing=false){
  let r=existing?(data.forecastRules||[])[i]:fcCandidates[i];
  let name=prompt('Descrição',r?.name||'');
  if(!name)return;
  let type=r?.type|| (confirm('É uma receita? OK = receita; Cancelar = despesa')?'income':'expense');
  let amount=prompt('Valor mensal em reais',r?.amount||'');
  if(amount===null)return;
  amount=Number(amount.replace(',','.'));
  if(!Number.isFinite(amount)||amount<=0)return alert('Valor inválido');
  let start=prompt('Primeiro mês (AAAA-MM)',r?.start||shift(new Date().toLocaleDateString('sv-SE'),1).slice(0,7));
  if(!start||!/^\d{4}-(0[1-9]|1[0-2])$/.test(start))return;
  let end=prompt('Último mês (AAAA-MM), vazio = sem término',r?.end||'');
  if(end===null||end&&(!/^\d{4}-(0[1-9]|1[0-2])$/.test(end)||end<start))return;
  let freq=prompt('Frequência em meses: 1 mensal, 3 trimestral, 6 semestral, 12 anual, 0 única',String(r?.freq??1));
  if(freq===null||![0,1,3,6,12].includes(Number(freq)))return;
  let next={...r,id:r?.id||crypto.randomUUID(),name,type,amount,start,end,freq:Number(freq),active:true};
  delete next.ts;
  data.forecastRules=[...(data.forecastRules||[])];
  if(existing)data.forecastRules[i]=next;else data.forecastRules.push(next);
  save()
}
function fcMonth(m){
  let actual=allTx().filter(t=>t.date.startsWith(m)&&!t.projected),projected=allTx().filter(t=>t.date.startsWith(m)&&t.projected),rules=[];
  for(let r of data.forecastRules||[]){
    if(!r.active||m<r.start||r.end&&m>r.end)continue;
    let diff=(+m.slice(0,4)- +r.start.slice(0,4))*12+ +m.slice(5)- +r.start.slice(5);
    if(r.freq?diff%r.freq!==0:diff!==0)continue;
    let matches=r.key?actual.filter(t=>fcKey(t)===r.key):[];
    let paid=matches.reduce((s,t)=>s+t.amount,0);
    let remaining=matches.length?0:r.amount;
    rules.push({...r,paid,remaining,matches});
  }
  let inc=actual.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount,0),exp=actual.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0),pi=rules.filter(r=>r.type==='income').reduce((s,r)=>s+r.remaining,0),pe=projected.reduce((s,t)=>s+t.amount,0)+rules.filter(r=>r.type==='expense').reduce((s,r)=>s+r.remaining,0);
  return {actual,projected,rules,inc,exp,pi,pe}
}
function fcDetail(m){
  let x=fcMonth(m),d=document.getElementById('fcDialog');
  if(!d){d=document.createElement('dialog');d.id='fcDialog';document.body.append(d)}
  const signed=(v)=> (v>0?'+ ':v<0?'− ':'')+money(Math.abs(v)), cls=v=>v>0?'fc-positive':v<0?'fc-negative':'', month=new Date(m+'-15T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
  const row=(name,type,amount,meta)=>({name,type,amount:type==='expense'?-amount:amount,meta});
  const rules=x.rules.filter(r=>!r.matches.length).map(r=>row(r.name,r.type,r.remaining,r.key?'Recorrência · Projetada':'Projeção manual'));
  const cards=x.projected.map(t=>row(t.desc,t.type,t.amount,'Cartão · Parcela projetada'+(t.pay?' · '+t.pay:'')));
  const actual=x.actual.map(t=>row(t.desc,t.type,t.amount,'Registrado'));
  const entries=rules.filter(r=>r.type==='income'), exits=rules.filter(r=>r.type==='expense'), cardEntries=cards.filter(r=>r.type==='income'), cardExits=cards.filter(r=>r.type==='expense');
  const section=(title,rows,kind)=>{
    let sorted=[...rows].sort((a,b)=>Math.abs(b.amount)-Math.abs(a.amount)), total=rows.reduce((a,r)=>a+r.amount,0);
    return `<div class="fcd-group" data-kind="${kind}" ${kind==='actual'?'data-actual="1"':''}><div class="fcd-grouphead"><div><b>${title}</b><small>${rows.length} lançamento(s)</small></div><strong class="${cls(total)}">${signed(total)}</strong></div>${sorted.length?sorted.map(r=>`<div class="fcd-row" data-direction="${r.type}"><span class="fcd-symbol ${cls(r.amount)}">${r.amount<0?'↘':'↗'}</span><div class="fcd-name"><b>${esc(r.name)}</b><small>${esc(r.meta)}</small></div><strong class="${cls(r.amount)}">${signed(r.amount)}</strong></div>`).join(''):'<p class="fcd-empty">Nenhum lançamento nesta seção.</p>'}</div>`
  };
  let net=x.pi-x.pe;
  d.innerHTML=`<div class="fcd-head"><h2 tabindex="-1" autofocus>${esc(month)}</h2><button onclick="$('fcDialog').close()">Fechar</button></div><div class="fcd-summary"><small>RESULTADO PROJETADO DO MÊS</small><strong class="${cls(net)}">${signed(net)}</strong><div class="fcd-totals"><div><small>↗ Entradas projetadas</small><b class="fc-positive">${signed(x.pi)}</b></div><div><small>↘ Saídas projetadas</small><b class="fc-negative">${signed(-x.pe)}</b></div></div><small>Não inclui lançamentos já registrados nem saldo inicial.</small></div><div class="fcd-tabs" role="group" aria-label="Filtrar projeções">${[['all','Todas'],['income','Entradas'],['expense','Saídas']].map(([k,n])=>`<button type="button" data-fcfilter="${k}" aria-pressed="${k==='all'}">${n}</button>`).join('')}</div>${section('Entradas · Recorrências e manuais',entries,'income')}${section('Saídas · Recorrências e manuais',exits,'expense')}${section('Saídas · Parcelas de cartão',cardExits,'expense')}${cardEntries.length?section('Entradas · Cartão',cardEntries,'income'):''}${section('Lançamentos registrados',actual,'actual')}`;
  d.querySelectorAll('[data-fcfilter]').forEach(b=>b.onclick=()=>{
    let k=b.dataset.fcfilter;
    d.querySelectorAll('[data-fcfilter]').forEach(v=>v.setAttribute('aria-pressed',String(v===b)));
    d.querySelectorAll('[data-kind]').forEach(g=>{g.hidden=k!=='all'&&g.dataset.kind!==k;});
  });
  if(!d.open)d.showModal();
  d.scrollTop=0;
  d.querySelector('h2').focus({preventScroll:true});
}
function fcIgnore(i){
  let r=fcCandidates[i];
  if(!r)return;
  data.forecastIgnored=[...(data.forecastIgnored||[]).filter(x=>x.key!==r.key),{key:r.key,name:r.name,amount:r.amount,type:r.type,reason:'Ignorada manualmente'}];
  save()
}
function fcRestore(i){data.forecastIgnored.splice(i,1);save()}
function fcDelete(i){
  let r=(data.forecastRules||[])[i];
  if(!r||!confirm('Excluir a projeção de '+r.name+'? Os lançamentos reais serão preservados.'))return;
  if(r.key)data.forecastIgnored=[...(data.forecastIgnored||[]).filter(x=>x.key!==r.key),{key:r.key,name:r.name,amount:r.amount,type:r.type,reason:'Ignorada manualmente'}];
  data.forecastRules.splice(i,1);
  save()
}
function fcCard(r,i,mode){
  let income=r.type==='income',suggest=mode==='suggest',ignored=mode==='ignored';
  return `<article class="fccard"><div class="fctop"><span class="fcicon">${income?'↗':'↘'}</span><div class="fcname"><small>${income?'RECEITA':'DESPESA'} · ${suggest?Object.keys(r.months).length+'/6 meses':ignored?'Ignorada':r.active?'Ativa':'Suspensa'}</small><b>${esc(r.name)}</b></div></div><div class="fcvalue">${money(r.amount)} <small>/ ${suggest||ignored||r.freq===1?'mês':r.freq===0?'evento':r.freq+' meses'}</small></div>${ignored?`<p><small>${esc(r.reason||'Ignorada anteriormente; motivo não registrado.')}</small></p>`:''}${suggest?`<details><summary>Memória de cálculo</summary>${Object.entries(r.months).sort().map(([m,v])=>`<div class="line">${m.slice(5)}/${m.slice(0,4)}<b>${money(v)}</b></div>`).join('')}${r.ts.map(t=>`<small>${esc(t.date+' · '+t.desc)} · ${money(t.amount)}</small><br>`).join('')}</details>`:''}<div class="fcactions">${suggest?`<button class="fcmuted" onclick="fcIgnore(${i})">Ignorar</button><button class="fcprimary" onclick="fcEdit(${i})">Revisar</button>`:ignored?`<button class="fcprimary" onclick="fcRestore(${i})">Restaurar sugestão</button>`:`<button onclick="fcEdit(${i},true)">Editar</button><button onclick="data.forecastRules[${i}].active=!data.forecastRules[${i}].active;save()">${r.active?'Pausar':'Ativar'}</button><button class="fcmuted" onclick="fcDelete(${i})">Excluir</button>`}</div></article>`
}
function fcSeries(months){
  let acc=0;
  return months.map(m=>{
    let x=fcMonth(m),inc=x.inc+x.pi,out=x.exp+x.pe,net=inc-out;
    acc+=net;
    return {m,x,inc,out,net,acc}
  })
}
function fcGraph(a){
  let max=Math.max(1,...a.flatMap(z=>[Math.abs(z.acc),z.inc,z.out])),y=v=>85-v/max*65,xx=i=>22+i*26;
  return `<div class="insightpanel"><h3>Fluxo previsto · 12 meses</h3><small>Receitas · Despesas · Saldo acumulado (a partir de zero)</small><svg viewBox="0 0 330 170" style="width:100%;height:auto" role="img" aria-label="Gráfico de projeção financeira"><line x1="12" y1="85" x2="322" y2="85" stroke="currentColor" opacity=".25"/>${a.map((z,i)=>`<rect x="${xx(i)-7}" y="${y(z.inc)}" width="6" height="${85-y(z.inc)}" fill="#25845b"/><rect x="${xx(i)}" y="${y(z.out)}" width="6" height="${85-y(z.out)}" fill="#c65a60"/><text x="${xx(i)}" y="164" text-anchor="middle" font-size="8" fill="currentColor">${z.m.slice(5)}</text>`).join('')}<polyline fill="none" stroke="#9670cf" stroke-width="2.5" points="${a.map((z,i)=>`${xx(i)},${y(z.acc)}`).join(' ')}"/></svg><div class="line">Saldo acumulado previsto <b>${money(a.at(-1).acc)}</b></div><small>Verde: receitas · vermelho: despesas · lilás: saldo acumulado. Não inclui patrimônio inicial.</small></div>`
}
let insightTag='',insightCat='';
function insightData(m,tag='',cat=''){
  let all=allTx().filter(t=>!t.projected&&t.type==='expense'&&t.date.startsWith(m)),rows=all.filter(t=>(!tag||txMeta(t).tags.includes(tag))&&(!cat||t.cat===cat||catRoot(t.cat)===cat)),levels=Array(6).fill(0);
  for(let t of rows){let l=txMeta(t).level;levels[l>=1&&l<=5?l:0]+=t.amount}
  return {all,rows,levels,total:levels.reduce((a,b)=>a+b,0)}
}
function insightSim(){
  let a=Number($('insCut1').value),b=Number($('insCut2').value),v=Number($('insCut1').dataset.base)*a/100+Number($('insCut2').dataset.base)*b/100;
  $('insSave').textContent=money(v)+' / mês · '+money(v*12)+' / ano';
  $('insPct1').textContent=a+'%';
  $('insPct2').textContent=b+'%'
}
function insightsUI(){
  let m=$('month').value,{all,rows,levels,total}=insightData(m,insightTag,insightCat),colors=['#aaa','#c65a60','#e58c49','#d5ad43','#83b957','#25845b'],names=['Sem avaliação',...essNames],budgets=cats.filter(c=>Number(catInfo(c).budget)>0).map(c=>{
    let v=all.filter(t=>t.cat===c||catRoot(t.cat)===c).reduce((s,t)=>s+t.amount,0),b=Number(catInfo(c).budget);
    return `<div class="line"><span>${esc(c)}<br><small>${money(v)} / ${money(b)}</small></span><b>${Math.round(v/b*100)}%</b></div>`
  }).join('');
  return `<section class="insightpanel"><small>MONO INSIGHTS · ${esc(m.slice(5)+'/'+m.slice(0,4))}</small><h2>Essencialidade dos gastos</h2><div class="grid"><label>Categoria<select onchange="insightCat=this.value;render()"><option value="">Todas</option>${cats.map(c=>`<option value="${esc(c)}" ${c===insightCat?'selected':''}>${esc(c)}</option>`).join('')}</select></label><label>Tag<select onchange="insightTag=this.value;render()"><option value="">Todas</option>${(data.tags||[]).map(t=>`<option value="${esc(t.name)}" ${t.name===insightTag?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label></div><h3>${money(total)}</h3><small>${rows.length} despesas registradas · ${total?Math.round((total-levels[0])/total*100):0}% do valor avaliado</small><div class="insbar">${levels.map((v,i)=>`<i style="background:${colors[i]};width:${total?Math.max(0,v/total*100):0}%"></i>`).join('')}</div>${[5,4,3,2,1,0].map(i=>`<div class="line"><span><i class="insdot" style="background:${colors[i]}"></i> ${names[i]}</span><b>${money(levels[i])}</b></div>`).join('')}<h3>Simulador de economia</h3><label>Supérfluas · <span id="insPct1">100%</span><input id="insCut1" type="range" min="0" max="100" value="100" data-base="${levels[1]}" oninput="insightSim()"></label><label>Dispensáveis · <span id="insPct2">50%</span><input id="insCut2" type="range" min="0" max="100" value="50" data-base="${levels[2]}" oninput="insightSim()"></label><h3 id="insSave">${money(levels[1]+levels[2]/2)} / mês · ${money((levels[1]+levels[2]/2)*12)} / ano</h3><small>Simulação baseada no mês selecionado, sem alterar registros ou projeções.</small><h3>Orçamento por categoria</h3><small>Despesas realizadas do mês inteiro, sem filtros de tag ou categoria. Orçamentos de pais e filhos podem se sobrepor.</small>${budgets||'<p>Defina orçamentos em Mais → Categorias.</p>'}</section>`
}
function fcUI(){
  let now=new Date().toLocaleDateString('sv-SE').slice(0,7),months=Array.from({length:12},(_,i)=>shift(now+'-01',i+1).slice(0,7));
  fcCandidates=fcSuggestions();
  let ignored=data.forecastIgnored||[],rules=data.forecastRules||[],series=fcSeries(months),worst=series.reduce((a,b)=>b.net<a.net?b:a);
  return `<section class="fcsection"><div class="fchead"><small>MONO FORECAST · 12 MESES</small><h2>Projeção financeira</h2><p>Planeje o futuro sem alterar seu patrimônio atual.</p></div><div class="fcnav">${[['calendar','Calendário'],['suggest','Sugestões ('+fcCandidates.length+')'],['rules','Recorrências ('+rules.length+')'],['ignored','Ignoradas ('+ignored.length+')']].map(([k,n])=>`<button class="${fcView===k?'fcprimary':''}" onclick="fcView='${k}';render()">${n}</button>`).join('')}</div><button class="wide fcadd" onclick="fcEdit(-1)">＋ Nova projeção manual</button>${fcView==='suggest'?fcCandidates.map((r,i)=>fcCard(r,i,'suggest')).join('')||'<p>Nenhuma sugestão nova.</p>':fcView==='ignored'?ignored.map((r,i)=>fcCard(r,i,'ignored')).join('')||'<p>Nenhuma sugestão ignorada.</p>':fcView==='rules'?rules.map((r,i)=>fcCard(r,i,'rules')).join('')||'<p>Nenhuma recorrência aprovada.</p>':fcGraph(series)+series.map(z=>{
    let m=z.m,x=z.x;
    return `<details class="fccard fcmonth"><summary><span>${m.slice(5)}/${m.slice(0,4)} ${m===worst.m?' · Maior pressão':''}</span><small>Saldo previsto: ${money(z.net)} · Saídas: ${money(z.out)}</small></summary><div class="line">Receitas registradas <b>${money(x.inc)}</b></div><div class="line">Receitas projetadas <b>${money(x.pi)}</b></div><div class="line">Despesas registradas <b>${money(x.exp)}</b></div><div class="line">Despesas projetadas <b>${money(x.pe)}</b></div><button onclick="fcDetail('${m}')">Ver composição</button></details>`
  }).join('')}<p><small>Projeções manuais não são conciliadas automaticamente. Revise as estimativas.</small></p></section>`
}
const essNames=['Supérflua','Dispensável','Importante','Necessária','Essencial'];
const suggestedParents={'Energia elétrica':'Moradia','Internet':'Moradia','Farmácia':'Saúde','Combustível':'Transporte','BlaBlaCar':'Transporte','Inglês':'Educação'};
function catInfo(c){
  return data.catInfo?.[c]||{parent:suggestedParents[c]||'',type:['Contas próprias','Cartões de crédito','Pagamentos de faturas'].includes(c)?'neutral':'both',budget:0}
}
function catRoot(c){
  let seen=new Set();
  while(catInfo(c).parent&&cats.includes(catInfo(c).parent)&&!seen.has(c)){seen.add(c);c=catInfo(c).parent}
  return c
}
