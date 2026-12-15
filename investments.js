function investOpen(){
  let d=document.createElement('dialog');
  d.innerHTML=`<form id="investForm"><h2>Registrar posição</h2><label>Instituição<select name="institution">${investBanks.map(x=>`<option>${x}</option>`).join('')}</select></label><label>Tipo<select name="type">${investTypes.map(x=>`<option>${x}</option>`).join('')}</select></label><label>Nome do ativo ou reserva<input name="name" required maxlength="100"></label><label>Data da posição<input name="date" type="date" required value="${investDate()}" max="${investDate()}"></label><label>Valor atual (R$)<input name="value" type="number" min="0" step="0.01" required></label><label>Capital líquido aportado (opcional, R$)<input name="cost" type="number" min="0" step="0.01"></label><p>Informe a posição total deste ativo, não o valor de um novo aporte. Não inclua saldo já registrado em outro ativo.</p><button class="primary wide" type="submit">Salvar posição</button><button type="button" onclick="this.closest('dialog').close()">Cancelar</button></form>`;
  document.body.append(d);
  d.addEventListener('close',()=>d.remove());
  d.querySelector('form').onsubmit=async e=>{
    e.preventDefault();
    let f=new FormData(e.target),p={id:id(),institution:f.get('institution'),type:f.get('type'),name:f.get('name').trim(),date:f.get('date'),value:Number(f.get('value')),cost:f.get('cost')===''?null:Number(f.get('cost'))};
    if(!p.name||!Number.isFinite(p.value)||p.value<0||p.date>investDate()||p.cost!==null&&(!Number.isFinite(p.cost)||p.cost<0))return alert('Posição inválida');
    let old=data.investPositions||[],same=x=>x.institution===p.institution&&x.type===p.type&&x.name===p.name&&x.date===p.date;
    if(old.some(same)&&!confirm('Substituir posição deste ativo nesta data?'))return;
    let next={...data,investPositions:[...old.filter(x=>!same(x)),p]};
    try{await persist(next);data=next;d.close();render()}catch(e){alert(e.message)}
  };
  d.showModal()
}
async function investDelete(k){
  if(!confirm('Excluir este registro de posição?'))return;
  let next={...data,investPositions:(data.investPositions||[]).filter(x=>x.id!==k)};
  try{await persist(next);data=next;render()}catch(e){alert(e.message)}
}
function investChart(){
  let all=data.investPositions||[],end=investDate(),start=new Date(end+'T12:00:00');
  start.setMonth(start.getMonth()-investPeriod);
  let from=investPeriod===1200?'0000-01-01':start.toLocaleDateString('sv-SE'),dates=[...new Set(all.map(x=>x.date).filter(x=>x>=from&&x<=end))].sort();
  if(all.some(x=>x.date<from))dates.unshift(from);
  if(!dates.length)return '<p>Registre posições em datas diferentes para visualizar a evolução.</p>';
  let vals=dates.map(d=>investTotal(investLatest(d))),max=Math.max(1,...vals),min=0,pts=vals.map((v,i)=>[dates.length===1?160:12+i*296/(dates.length-1),125-v/max*110]);
  return `<svg viewBox="0 0 320 145" width="100%" role="img" aria-label="Evolução das posições registradas"><defs><linearGradient id="ivfade" x2="0" y2="1"><stop stop-color="#b49aff" stop-opacity=".45"/><stop offset="1" stop-color="#b49aff" stop-opacity="0"/></linearGradient></defs>${[25,75,125].map(y=>`<path d="M12 ${y}H308" stroke="#ffffff" opacity=".15" stroke-dasharray="3 5"/>`).join('')}<path d="M${pts[0][0]} 125 ${pts.map(p=>'L'+p.join(' ')).join(' ')} L${pts.at(-1)[0]} 125Z" fill="url(#ivfade)"/><polyline points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#c4a7ff" stroke-width="3"/>${pts.map((p,i)=>`<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="#c4a7ff"><title>${dates[i]} · ${money(vals[i])}</title></circle>`).join('')}</svg><div class="toolbar"><small>${dates[0]}</small><small>${dates.at(-1)}</small></div><small>Última posição conhecida de cada ativo; não representa cotação diária.</small>`
}
function investUI(){
  let p=investLatest(investDate()),total=investTotal(p),known=p.length&&p.every(x=>x.cost!==null&&Number.isFinite(x.cost)),cost=p.reduce((s,x)=>s+(x.cost||0),0),groups={};
  for(let x of p)groups[x[investGroup]]=(groups[x[investGroup]]||0)+x.value;
  let colors=['#f49b54','#9878ce','#3974e8','#00a5de','#d9b52c','#7c9ebb'],entries=Object.entries(groups).sort((a,b)=>b[1]-a[1]);
  return `<section class="hero"><small>MONO INVEST · POSIÇÃO REGISTRADA</small><strong>${p.length?money(total):'Sem posição'}</strong>${known?`<small>Resultado sobre capital líquido: ${money(total-cost)}${cost>0?' · '+((total-cost)/cost*100).toFixed(2)+'%':''}</small>`:'<small>Capital aportado ou posição pendente de atualização</small>'}${investChart()}<div class="uxgrid">${[[1,'1M'],[3,'3M'],[6,'6M'],[12,'1A'],[1200,'Tudo']].map(([n,l])=>`<button class="${investPeriod===n?'active':''}" onclick="investPeriod=${n};render()">${l}</button>`).join('')}</div></section><button class="primary wide" onclick="investOpen()">＋ Registrar posição</button><section><h2>Composição da carteira</h2><div class="uxgrid"><button onclick="investGroup='institution';render()" class="${investGroup==='institution'?'active':''}">Instituição</button><button onclick="investGroup='type';render()" class="${investGroup==='type'?'active':''}">Tipo</button></div>${total>0?`<div style="display:flex;height:14px;border-radius:10px;overflow:hidden;margin:16px 0">${entries.map(([n,v],i)=>`<div style="width:${v/total*100}%;background:${colors[i%colors.length]}"></div>`).join('')}</div>`:''}${entries.map(([n,v],i)=>`<div class="line"><span style="color:${colors[i%colors.length]}">●</span><span>${esc(n)}</span><b>${money(v)} · ${total?(v/total*100).toFixed(1):0}%</b></div>`).join('')||'<p>Nenhuma posição registrada.</p>'}</section><section><h2>Minhas instituições</h2>${[...new Set([...investBanks.slice(0,2),...p.map(x=>x.institution)])].map(n=>{
    let a=p.filter(x=>x.institution===n);
    return `<details style="padding:12px 0;border-bottom:1px solid #8884"><summary><b>${esc(n)}</b> · ${a.length?money(investTotal(a)):'Posição pendente'}</summary>${a.map(x=>`<div class="line"><span>${esc(x.name)}<br><small>${esc(x.type)} · ${x.date}</small></span><b>${money(x.value)}</b></div>`).join('')||'<p>Registre a posição atual desta instituição.</p>'}</details>`
  }).join('')}</section>`
}
function investMoves(){
  let rows=(data.bank||[]).filter(r=>r.kind==='Investimento'||r.kind==='Receita'&&r.cat==='Investimentos').sort((a,b)=>b.date.localeCompare(a.date));
  return `<section><h2>Movimentações de investimentos</h2><p>Movimentos identificados nos extratos. Não são somados à posição nem considerados rentabilidade automaticamente.</p>${rows.map(r=>`<div class="line"><span>${esc(walletInstitution(r))} · ${esc(r.desc)}<br><small>${r.date} · ${r.kind==='Receita'?'Rendimento':'Movimentação patrimonial'}</small></span><b>${money((r.c-r.b)/100)}</b></div>`).join('')||'<p>Nenhuma movimentação identificada.</p>'}</section>`
}
function investHistory(){
  return `<section><h2>Histórico de posições</h2>${(data.investPositions||[]).slice().sort((a,b)=>b.date.localeCompare(a.date)).map(p=>`<div class="line"><span>${esc(p.institution)} · ${esc(p.name)}<br><small>${p.date} · ${esc(p.type)}</small></span><b>${money(p.value)}</b><button onclick="investDelete('${p.id}')">×</button></div>`).join('')||'<p>Nenhum registro.</p>'}</section>`
}
let investPage='Resumo';
function investFlow(end=investDate(),source=data.bank||[]){
  let rows=[],groups=new Map(),total=0,capital=0,yieldNet=0;
  for(let r of source){
    if(r.date<'2026-01-01'||r.date>end)continue;
    let n=normRule(r.desc+' '+(r.detail||'')),cat=normRule(r.cat),v=Number(r.c||0)-Number(r.b||0),bank=walletInstitution(r),kind=r.kind, income=kind==='Receita'&&cat==='INVESTIMENTOS',fee=kind==='Despesa'&&cat==='INVESTIMENTOS'&&/IRRF|IOF|IMPOSTO|TAXA|CORRETAGEM/.test(n);
    if(!Number.isSafeInteger(v)||!v||!(kind==='Investimento'||income||fee))continue;
    let type=/COFRINHO/.test(n)?'Cofrinhos':/CAIXINHA/.test(n)?'Caixinhas':/TESOURO/.test(n)?'Tesouro Direto':/\bCDB\b/.test(n)?'CDB':/\bLC[IA]\b/.test(n)?'LCI/LCA':/\bFII\b/.test(n)?'FIIs':/\bETF\b/.test(n)?'ETFs':/ACOES/.test(n)?'Ações':bank==='Clear'?'Corretora · tipo não identificado':income&&['99Pay','Mercado Pago','Nubank'].includes(bank)?'Reserva remunerada':'Tipo não identificado';
    let delta=income||fee?v:-v;
    if(bank==='99Pay'){
      if(/COFRINHO/.test(n)){
        type='Cofrinhos';
        if(/LUCRO|RENDIMENTO/.test(n)){income=true;fee=false;delta=v}else if(/DEPOSITO|APLICACAO/.test(n)){income=false;fee=false;delta=Math.abs(v)}else if(/RESGATE|RETIRADA|SAQUE/.test(n)){income=false;fee=false;delta=-Math.abs(v)}else if(!fee)continue;
      }else if(income){continue;}
    }
    type=r.investType||(data.investIdentity||{})[bankIdentity(r)]||investLearn(r)||type;
    let key=JSON.stringify([bank,type]);
    let g=groups.get(key)||{bank,type,value:0,capital:0,yield:0};
    g.value+=delta;
    if(income||fee){g.yield+=delta;yieldNet+=delta}else{g.capital+=delta;capital+=delta}
    groups.set(key,g);
    total+=delta;
    rows.push({r,bank,type,delta,label:income?'Rendimento':fee?'Tributo / taxa':delta>0?'Aplicação':'Resgate'});
  }
  for(let o of data.investOpening||[]){
    if(o.date>end)continue;
    let key=JSON.stringify([o.bank,o.type]),g=groups.get(key)||{bank:o.bank,type:o.type,value:0,capital:0,yield:0};
    g.value+=o.value;
    g.opening=(g.opening||0)+o.value;
    groups.set(key,g);
    total+=o.value;
  }
  return {rows:rows.sort((a,b)=>b.r.date.localeCompare(a.r.date)),groups:[...groups.values()],total,capital,yieldNet};
}
function investFlowChart(x){
  let {start,end}=investWindow(),dates=[...new Set([start,...x.rows.map(a=>a.r.date).filter(a=>a>=start),end])].sort(),flows=dates.map(d=>investFlow(d)),vals=flows.map(f=>f.total/100),cap=flows.map(f=>(f.capital+f.groups.reduce((s,g)=>s+(g.opening||0),0))/100),lo=Math.min(0,...vals,...cap),hi=Math.max(1,...vals,...cap),day=d=>Date.parse(d+'T00:00:00Z'),px=d=>65+243*(day(d)-day(start))/Math.max(86400000,day(end)-day(start)),py=v=>125-(v-lo)/(hi-lo)*110,fmt=d=>d.slice(8)+'/'+d.slice(5,7)+'/'+d.slice(2,4);
  return `<svg viewBox="0 0 320 145" width="100%" role="img" aria-label="Posição e capital líquido">${[0,.5,1].map(f=>`<text x="2" y="${125-f*110}" fill="currentColor" font-size="8">${esc(money(lo+(hi-lo)*f))}</text>`).join('')}<polyline points="${dates.map((d,i)=>px(d)+','+py(cap[i])).join(' ')}" fill="none" stroke="#f49b54" stroke-width="2" stroke-dasharray="4 3"/><polyline points="${dates.map((d,i)=>px(d)+','+py(vals[i])).join(' ')}" fill="none" stroke="#c4a7ff" stroke-width="3"/>${dates.map((d,i)=>`<circle cx="${px(d)}" cy="${py(vals[i])}" r="5" fill="#c4a7ff" onclick="document.getElementById('investTip').textContent=this.textContent"><title>${fmt(d)} · ${money(vals[i])} · capital ${money(cap[i])}</title></circle>`).join('')}</svg><div class="toolbar"><small>${fmt(start)}</small><small>${fmt(end)}</small></div><small>● Posição · ┄ Capital líquido + abertura</small><small id="investTip" aria-live="polite">Toque em um ponto</small>`
}
let investFilter=null,investShowAll=false;
function investDrill(i,mode){
  let x=investFlow();
  if(mode==='pair'){let g=x.groups[i];if(!g)return;investFilter={bank:g.bank,type:g.type}}else if(mode==='bank'){investFilter={bank:[...new Set(x.groups.map(g=>g.bank))][i]}}else{
    let key=investGroup==='institution'?'bank':'type';
    investFilter={[key]:[...new Set(x.groups.map(g=>g[key]))][i]}
  }
  investShowAll=false;
  investPage='Movimentações';
  render();
  window.scrollTo(0,0)
}
function investReview(x){
  let f=investFilter||{},match=a=>(!f.bank||a.bank===f.bank)&&(!f.type||a.type===f.type),rows=x.rows.filter(match),sum=rows.reduce((s,a)=>s+a.delta,0),map=new Map(rows.map(a=>[a.r,a])),all=investShowAll?(data.bank||[]).filter(r=>r.date>='2026-01-01'&&r.date<=investDate()&&(!f.bank||walletInstitution(r)===f.bank)).sort((a,b)=>b.date.localeCompare(a.date)):rows.map(a=>a.r);
  return `<section><div class="toolbar"><h2>Memória de cálculo</h2><button onclick="investPage='Resumo';investFilter=null;render()">Voltar</button></div><p>${esc([f.bank,f.type].filter(Boolean).join(' · ')||'Todas as instituições')}</p><strong style="font-size:26px">${money(sum/100)}</strong><p>Saldo inicial configurável · ${rows.length} lançamentos incluídos</p><div class="toolbar"><button onclick="investFilter=null;investShowAll=false;render()">Todas</button><button onclick="investShowAll=!investShowAll;render()">${investShowAll?'Só composição':'Ver também extrato completo'}</button></div>${all.map(r=>{
    let a=map.get(r),i=data.bank.indexOf(r);
    return monoCard(r.date,r.cat,r.detail||r.desc,[walletInstitution(r),r.kind,r.cat,a?a.label+' · '+a.type:'Fora da composição'].join(' · '),a?money(a.delta/100):'Não incluído',`<button onclick="smartOpen(${i})">Reclassificar</button>${a?`<button onclick="investEditType(${x.rows.indexOf(a)})">Tipo de investimento</button>`:''}`,`<small>Extrato: ${money((Number(r.c||0)-Number(r.b||0))/100)}</small>`)
  }).join('')||'<p>Nenhum lançamento nesta seleção.</p>'}</section>`
}
function investEditType(i,group=false){
  let x=investFlow(),g=group?x.groups[i]:x.rows[i];
  if(!g)return;
  let name=prompt('Tipo ou nome do investimento',g.type.includes('não identificado')?'':g.type);
  if(name===null||!name.trim())return;
  name=name.trim().slice(0,80);
  let rows=group?x.rows.filter(a=>a.bank===g.bank&&a.type===g.type):[g];
  if(group&&!confirm('Alterar '+rows.length+' movimentações desta instituição para '+name+'?'))return;
  let learn=confirm('Aprender este tipo para descrições idênticas futuras?');
  data.investIdentity=data.investIdentity||{};
  data.investRules=data.investRules||{};
  for(let a of rows){
    a.r.investType=name;
    if((data.bank||[]).filter(r=>bankIdentity(r)===bankIdentity(a.r)).length===1)data.investIdentity[bankIdentity(a.r)]=name;
    if(learn)data.investRules[investRuleKey(a.r)]=name;
  }
  save()
}
function investInstitutions(x){
  let banks=[...new Set(x.groups.map(g=>g.bank))],unknown=x.rows.filter(a=>a.type.includes('não identificado')),positive=x.groups.reduce((s,g)=>s+Math.max(0,g.value),0);
  return `<section class="invstructure"><div class="toolbar"><h2>Instituições</h2><button onclick="investUnknown()">Classificar (${unknown.length})</button></div>${banks.map((bank,i)=>{
    let gs=x.groups.filter(g=>g.bank===bank),v=gs.reduce((s,g)=>s+g.value,0),pct=positive?gs.reduce((s,g)=>s+Math.max(0,g.value),0)/positive*100:0;
    return `<details class="invbank"><summary><div><b>${esc(bank)}</b><small>${gs.length} modalidade(s) · ${pct.toFixed(1).replace('.',',')}% das posições positivas · retorno ${investRate(investMetrics(x,bank))}</small></div><strong>${money(v/100)}</strong></summary><div class="invchildren">${gs.map(g=>`<div class="invproduct"><div><small>PRODUTO / TIPO</small><b>${esc(g.type)}</b><small>${money(g.value/100)}</small></div><button onclick="investEditType(${x.groups.indexOf(g)},true)">Editar</button><button aria-label="Movimentações" onclick="investDrill(${x.groups.indexOf(g)},'pair')">›</button></div>`).join('')}<button class="wide" onclick="investDrill(${i},'bank')">Ver movimentações</button></div></details>`
  }).join('')||'<p>Nenhuma posição.</p>'}</section>`
}
function investUnknown(){
  let x=investFlow(),d=$('investUnknownDialog');
  if(!d){d=document.createElement('dialog');d.id='investUnknownDialog';document.body.append(d)}
  d.innerHTML=`<div class="toolbar"><h2>Classificar investimentos</h2><button onclick="$('investUnknownDialog').close()">Fechar</button></div>${x.rows.map((a,i)=>a.type.includes('não identificado')?`<div class="invproduct"><div><b>${esc(a.bank)}</b><small>${esc(a.r.date)} · ${esc(a.r.detail||a.r.desc)}</small><b>${money(a.delta/100)}</b></div><button onclick="$('investUnknownDialog').close();investEditType(${i})">Classificar</button></div>`:'').join('')||'<p>Nenhum item pendente.</p>'}`;
  d.showModal()
}
function investRuleKey(r){
  return JSON.stringify([walletInstitution(r),normRule(r.desc+' '+(r.detail||'')),r.kind,Math.sign(Number(r.c||0)-Number(r.b||0))])
}
function investLearn(r){return (data.investRules||{})[investRuleKey(r)]||''}
function investOpeningEdit(i=-1){
  let a=data.investOpening||[],o=a[i];
  let bank=prompt('Instituição (nome exatamente como na carteira)',o?.bank||'');
  if(!bank?.trim())return;
  let type=prompt('Modalidade',o?.type||'');
  if(!type?.trim())return;
  let v=prompt('Saldo em 01/01/2026, antes dos movimentos do dia (R$)',o?String(o.value/100):'0');
  if(v===null||!v.trim())return;
  let value=Math.round(Number(v.replace(',','.'))*100);
  if(!Number.isSafeInteger(value)||value<0)return alert('Valor inválido');
  if(a.some((r,j)=>j!==i&&r.bank===bank.trim()&&r.type===type.trim()))return alert('Já existe saldo inicial para esta modalidade');
  data.investOpening=[...a];
  let next={bank:bank.trim(),type:type.trim(),value,date:'2026-01-01'};
  if(i<0)data.investOpening.push(next);else data.investOpening[i]=next;
  save()
}
function investOpeningUI(){
  return `<section><h2>Saldo inicial</h2><p>Posição anterior aos movimentos de 01/01/2026. Não inclua aportes já importados.</p><button class="wide" onclick="investOpeningEdit()">＋ Saldo inicial</button>${(data.investOpening||[]).map((o,i)=>`<div class="line"><span>${esc(o.bank)} · ${esc(o.type)}<br>${money(o.value/100)}</span><button onclick="investOpeningEdit(${i})">Editar</button><button onclick="if(confirm('Excluir saldo inicial?')){data.investOpening.splice(${i},1);save()}">×</button></div>`).join('')}</section>`
}
function investWindow(){
  let end=investDate(),d=new Date(end+'T12:00:00');
  d.setDate(1);
  d.setMonth(d.getMonth()-investPeriod+1);
  return {end,start:investPeriod===1200?'2026-01-01':(d.toLocaleDateString('sv-SE')<'2026-01-01'?'2026-01-01':d.toLocaleDateString('sv-SE'))}
}
function investMetrics(x,bank){
  let {start,end}=investWindow(),day=s=>Date.parse(s+'T00:00:00Z')/86400000,days=day(end)-day(start)+1,prior=new Date((day(start)-1)*86400000).toISOString().slice(0,10),opening=investFlow(prior).groups.filter(g=>!bank||g.bank===bank).reduce((s,g)=>s+g.value,0);
  if(start==='2026-01-01')opening=(data.investOpening||[]).filter(o=>!bank||o.bank===bank).reduce((s,o)=>s+o.value,0);
  let rows=x.rows.filter(a=>a.r.date>=start&&a.r.date<=end&&(!bank||a.bank===bank)),ap=0,re=0,ren=0,tax=0,base=opening;
  for(let a of rows){
    if(a.label==='Aplicação'||a.label==='Resgate'){base+=a.delta*(day(end)-day(a.r.date)+1)/days;if(a.delta>0)ap+=a.delta;else re-=a.delta}else if(a.label==='Rendimento')ren+=a.delta;else tax+=a.delta
  }
  return {opening,ap,re,ren,tax,rate:base>0?(ren+tax)/base*100:null}
}
function investRate(m){
  return m.rate===null?'Não calculável':m.rate.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%'
}
function investMetricsUI(x){
  let m=investMetrics(x);
  return `<section><h2>Desempenho do período</h2><div class="grid">${[['Saldo inicial',m.opening],['Aportes',m.ap],['Resgates',m.re],['Rendimentos',m.ren],['Tributos / taxas',m.tax]].map(([n,v])=>`<div><small>${n}</small><b>${money(v/100)}</b></div>`).join('')}<div><small>Retorno registrado estimado</small><b>${investRate(m)}</b></div></div><p>Capital ponderado por dias (Modified Dietz simplificado, fluxos no início do dia). Não inclui valorização não registrada; não é retorno de mercado.</p></section>`
}
function investStandalone(){
  let x=investFlow(),menu=`<div class="subnav">${['Resumo','Movimentações','Posições manuais'].map(n=>`<button class="${investPage===n?'active':''}" onclick="investPage='${n}';investFilter=null;investShowAll=false;render()">${n}</button>`).join('')}</div>`;
  if(investPage==='Posições manuais')return menu+investOpeningUI()+'<section><p>Registros anteriores preservados, não incluídos no cálculo automático.</p></section>'+investHistory();
  if(investPage==='Movimentações')return menu+investReview(x);
  let grouped=new Map();
  for(let g of x.groups){let k=investGroup==='institution'?g.bank:g.type;grouped.set(k,(grouped.get(k)||0)+g.value)}
  let positive=[...grouped.values()].reduce((s,v)=>s+Math.max(0,v),0),colors=['#9878ce','#f49b54','#3974e8','#00a5de','#d9b52c'];
  return menu+`<section class="hero investhero"><small>MONO INVEST · POSIÇÃO POR EXTRATOS</small><strong>${money(x.total/100)}</strong><small>Desde 01/01/2026 · posição reconstruída</small>${investFlowChart(x)}<div class="investperiod">${[[1,'1M'],[3,'3M'],[6,'6M'],[12,'1A'],[1200,'Tudo']].map(([n,l])=>`<button class="${investPeriod===n?'active':''}" onclick="investPeriod=${n};render()">${l}</button>`).join('')}</div></section><section><div class="grid"><div><small>Capital líquido aportado</small><b>${money(x.capital/100)}</b></div><div><small>Rendimentos líquidos registrados</small><b>${money(x.yieldNet/100)}</b></div></div><p>Valor reconstruído, não cotação atual. Depende da classificação e cobertura dos extratos.</p></section>${investMetricsUI(x)}<section><h2>Composição</h2><div class="uxgrid"><button class="${investGroup==='institution'?'active':''}" onclick="investGroup='institution';render()">Instituição</button><button class="${investGroup==='type'?'active':''}" onclick="investGroup='type';render()">Tipo</button></div>${[...grouped].map(([n,v],i)=>`<button class="wide invdetail" onclick="investDrill(${i},'group')"><span>${esc(n)}</span><b>${money(v/100)} ›</b></button><div class="bar"><i style="background:${colors[i%colors.length]};width:${positive?Math.max(0,v)/positive*100:0}%"></i></div>`).join('')||'<p>Nenhum investimento classificado.</p>'}</section>${investInstitutions(x)}${x.groups.some(g=>g.value<0)?'<section><p>Há posições negativas por modalidade. Confira a classificação e os resgates; tipos não identificados não são redistribuídos automaticamente.</p></section>':''}`;
}

