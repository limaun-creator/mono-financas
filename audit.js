// Financial Audit: only stored source movements, never synthetic card projections.
let auditFilter={from:'',to:'',bank:'',nature:'',status:'',direction:'',q:'',sort:'date'},auditSelection=new Set(),auditVisible=[],auditUndoState=null,auditBusy=false;
function auditBankKey(r,i){return JSON.stringify(['bank',r.key||bankIdentity(r),r.key?null:i]);}
function auditSourceRows(d=data){
  let rows=[];
  for(let [i,r] of (d.bank||[]).entries()){
    let impact=['Receita','Despesa','Reembolso'].includes(r.kind)&&catInfo(r.cat).type!=='neutral';
    if(impact)continue;
    let nature=r.kind==='Revisar'?'Revisar':['Transferência','Investimento','Pagamento de cartão'].includes(r.kind)?r.kind:'Categoria sem resultado';
    rows.push({key:auditBankKey(r,i),source:'bank',i,r,date:r.date,desc:r.detail||r.desc||'',raw:r.desc||'',bank:walletInstitution(r),account:r.account||'',cat:r.cat||'Outros',nature,kind:r.kind,cents:Number(r.c||0)-Number(r.b||0)});
  }
  for(let [i,r] of (d.tx||[]).entries()){
    if(catInfo(r.cat).type!=='neutral')continue;
    rows.push({key:JSON.stringify(['manual',r.id,r.id?null:i]),source:'manual',i,r,date:r.date,desc:r.desc||'',raw:r.desc||'',bank:r.pay||'Manual',cat:r.cat,nature:'Categoria sem resultado',kind:r.type==='income'?'Receita':'Despesa',cents:Math.round(Number(r.amount||0)*100)*(r.type==='income'?1:-1)});
  }
  for(let [i,b] of (d.bills||[]).entries())for(let [j,r] of b.rows.entries()){
    if(catInfo(r.cat).type!=='neutral')continue;
    rows.push({key:JSON.stringify(['card',b.card,b.date,j]),source:'card',i,j,r,date:b.date,desc:r.desc+(r.count>1?` (${r.n}/${r.count})`:''),raw:r.desc,bank:cardLabel(b.card),cat:r.cat,nature:'Categoria sem resultado',kind:'Despesa',cents:-Number(r.cents||0)});
  }
  return rows.filter(x=>Number.isSafeInteger(x.cents));
}
function auditSignature(x){return JSON.stringify([x.date,x.cents,x.raw,x.cat,x.kind,x.source,x.account||'',x.bank]);}
function auditReviewed(x){return data.auditReviewed?.[x.key]===auditSignature(x);}
function auditFlags(x,rec){
  let f=[];
  if(x.nature==='Revisar')f.push('Natureza pendente');
  if(x.nature==='Categoria sem resultado')f.push('Categoria exclui o lançamento do resultado');
  if(x.nature==='Transferência')f.push('Consultar conciliação entre contas');
  if(x.nature==='Pagamento de cartão'){
    let p=rec.payments.find(p=>p.key===x.r.key);
    if(!p||p.left>0)f.push('Pagamento sem conciliação integral');else f.push('Pagamento conciliado com fatura');
  }
  if(x.source==='bank'&&x.nature==='Investimento'&&!/APLIC|RESGAT|COFRINHO|CAIXINHA|CDB|INVEST|TESOURO|REND/.test(normRule(x.raw)))f.push('Descrição não identifica claramente investimento');
  return f;
}
function auditTotals(rows){
  return rows.reduce((a,x)=>{if(x.cents>0)a.in+=x.cents;else a.out-=x.cents;return a},{in:0,out:0});
}
function auditFiltered(rows){
  let f=auditFilter;
  return rows.filter(x=>(!f.from||x.date>=f.from)&&(!f.to||x.date<=f.to)&&(!f.bank||x.bank===f.bank)&&(!f.nature||x.nature===f.nature)&&(!f.direction||(f.direction==='in'?x.cents>0:x.cents<0))&&(!f.status||(f.status==='done'?auditReviewed(x):!auditReviewed(x)))&&(!f.q||normRule(x.desc+' '+x.raw+' '+x.cat).includes(normRule(f.q)))).sort((a,b)=>f.sort==='date'?b.date.localeCompare(a.date):Math.abs(b.cents)-Math.abs(a.cents)||b.date.localeCompare(a.date));
}
function auditOptions(a,v){
  return [['','Todas'],...a.map(n=>Array.isArray(n)?n:[n,n])].map(([k,n])=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(n)}</option>`).join('');
}
function auditUI(){
  let a=auditSourceRows(),f=auditFilter;
  return `<section class="auditpanel"><h2>Auditoria financeira</h2><p>Confira movimentações excluídas do resultado, inclusive classificações pendentes. Entradas e saídas abaixo são volumes brutos, não receitas ou despesas.</p><div class="auditgrid"><label>De<input type="date" value="${esc(f.from)}" onchange="auditSet('from',this.value)"></label><label>Até<input type="date" value="${esc(f.to)}" onchange="auditSet('to',this.value)"></label><label>Instituição<select onchange="auditSet('bank',this.value)">${auditOptions([...new Set(a.map(x=>x.bank))].sort((a,b)=>a.localeCompare(b,'pt-BR')),f.bank)}</select></label><label>Natureza<select onchange="auditSet('nature',this.value)">${auditOptions([...new Set(a.map(x=>x.nature))].sort(),f.nature)}</select></label><label>Revisão<select onchange="auditSet('status',this.value)">${auditOptions([['pending','Pendentes'],['done','Conferidas']],f.status)}</select></label><label>Direção<select onchange="auditSet('direction',this.value)">${auditOptions([['in','Entradas'],['out','Saídas']],f.direction)}</select></label><label>Ordenar<select onchange="auditSet('sort',this.value)"><option value="value" ${f.sort==='value'?'selected':''}>Maior valor</option><option value="date" ${f.sort==='date'?'selected':''}>Mais recentes</option></select></label><button onclick="auditReset()">Todo histórico / limpar</button></div><input class="wide" placeholder="Buscar pessoa, descrição ou categoria" value="${esc(f.q)}" oninput="auditSet('q',this.value)"><div id="auditResults">${auditResults(a)}</div></section>`;
}
function auditClearSession(){
  auditUndoState=null;
  auditVisible=[];
  auditSelection.clear();
  auditFilter={from:'',to:'',bank:'',nature:'',status:'',direction:'',q:'',sort:'date'};
}
function auditReset(){
  auditFilter={from:'',to:'',bank:'',nature:'',status:'',direction:'',q:'',sort:'date'};
  auditSelection.clear();
  render();
}
function auditSet(k,v){auditFilter[k]=v;auditSelection.clear();auditRefresh();}
function auditRefresh(){let el=$('auditResults');if(el)el.innerHTML=auditResults(auditSourceRows());}

// Transfer reconciliation: read-only suggestions, based on full imported history.
function transferAccount(x){let r=x.r;return String(x.bank)+'|'+String(x.account||r.account||'');}
function transferDay(date){let t=Date.parse(date+'T00:00:00Z');return Number.isFinite(t)?t/86400000:NaN;}
function transferCandidates(x,all,days=2){
  let d=transferDay(x.date);
  if(!x.cents||!Number.isFinite(d))return [];
  return all.filter(y=>y.key!==x.key&&y.cents===-x.cents&&transferAccount(y)!==transferAccount(x)&&Math.abs(transferDay(y.date)-d)<=days).sort((a,b)=>Math.abs(transferDay(a.date)-d)-Math.abs(transferDay(b.date)-d)||a.date.localeCompare(b.date));
}
function transferMatch(all,days=2){
  let transfers=all.filter(x=>x.nature==='Transferência'&&x.cents),candidates=new Map(),pairs=new Map();
  for(let x of transfers)candidates.set(x.key,transferCandidates(x,transfers,days));
  for(let x of transfers){
    let c=candidates.get(x.key);
    if(c.length!==1)continue;
    let y=c[0],back=candidates.get(y.key);
    if(back?.length===1&&back[0].key===x.key){pairs.set(x.key,y);pairs.set(y.key,x);}
  }
  return {pairs,candidates};
}
function transferBreakdown(scope,all,days=2){
  let {pairs,candidates}=transferMatch(all,days),keys=new Set(scope.map(x=>x.key)),internal=[],outside=[],unmatched=[];
  for(let x of scope){
    let y=pairs.get(x.key);
    if(!y)unmatched.push(x);else if(keys.has(y.key))internal.push(x);else outside.push(x);
  }
  return {pairs,candidates,internal,outside,unmatched};
}
function transferAllBank(){
  return (data.bank||[]).map((r,i)=>({key:auditBankKey(r,i),r,i,date:r.date,desc:r.detail||r.desc||'',raw:r.desc||'',bank:walletInstitution(r),account:r.account||'',cat:r.cat||'Outros',kind:r.kind,nature:r.kind,cents:Number(r.c||0)-Number(r.b||0)})).filter(x=>Number.isSafeInteger(x.cents)&&x.cents!==0);
}
let transferWindow=2;
function transferSetWindow(v){transferWindow=Number(v)===0?0:2;auditRefresh();}
function transferNet(rows){let t=auditTotals(rows);return t.in-t.out;}
function transferSigned(v){return (v>0?'+ ':'')+money(v/100);}
function transferDate(s){return String(s||'').split('-').reverse().join('/');}
function transferMoney(v){return `<strong class="${financialColor(v)}">${esc(transferSigned(v))}</strong>`;}
function transferLine(x,indices,action=true){
  let i=indices.get(x.key),account=x.account?` · ${esc(String(x.account).split('|').pop().slice(-12))}`:'';
  return `<div class="transferline"><div><b>${esc(x.bank)}${account}</b><small>${esc(transferDate(x.date))} · ${esc(x.kind||x.nature||'Sem classificação')} · ${esc(x.cat)}</small><small>${esc(x.desc)}</small></div>${transferMoney(x.cents)}</div>${action&&i!==undefined?`<div class="transferactions"><button onclick="auditEdit(${i})">Reclassificar</button><button onclick="auditMark(${!auditReviewed(x)},${i})">${auditReviewed(x)?'Reabrir':'Conferir'}</button></div>`:''}`;
}
function transferGroupTable(rows,by,indices){
  let m=new Map();
  for(let x of rows){let k=by==='day'?x.date:transferAccount(x);if(!m.has(k))m.set(k,[]);m.get(k).push(x);}
  return [...m].sort((a,b)=>Math.abs(transferNet(b[1]))-Math.abs(transferNet(a[1]))||a[0].localeCompare(b[0])).map(([k,g])=>{
    let t=auditTotals(g);
    return `<details class="transfergroup"><summary><span>${esc(by==='day'?transferDate(k):k.replace('|',' · ').replace(/ · $/,''))}<small>${g.length} movimentos</small></span>${transferMoney(t.in-t.out)}</summary><div class="transfermini"><span>Entradas ${money(t.in/100)}</span><span>Saídas ${money(t.out/100)}</span></div>${g.map(x=>transferLine(x,indices)).join('')}</details>`
  }).join('')||'<p>Nenhum lançamento.</p>';
}
function transferPanel(rows){
  let scope=rows.filter(x=>x.source==='bank'&&x.nature==='Transferência');
  if(!scope.length)return '';
  let all=transferAllBank(),b=transferBreakdown(scope,all,transferWindow),indices=new Map(rows.map((x,i)=>[x.key,i])),net=transferNet(scope),un=transferNet(b.unmatched),out=transferNet(b.outside),pairs=b.internal.filter(x=>x.cents<0);
  let candidatesOther=all.filter(x=>x.nature!=='Transferência');
  return `<section class="transferpanel"><div class="transferhead"><small>CONCILIAÇÃO ENTRE CONTAS</small><h2>Diferença a investigar</h2>${transferMoney(net)}<p>Entradas menos saídas do filtro atual. Pares sugeridos não são confirmação de titularidade.</p></div><label>Janela de busca<select onchange="transferSetWindow(this.value)"><option value="0" ${transferWindow===0?'selected':''}>Somente mesmo dia</option><option value="2" ${transferWindow===2?'selected':''}>Mesmo dia ou até 2 dias de diferença</option></select></label><div class="transferdecomp"><div><span>Pares sugeridos no filtro<small>${pairs.length} pares · ${b.internal.length} movimentos</small></span>${transferMoney(transferNet(b.internal))}</div><div><span>Contrapartida fora do filtro<small>${b.outside.length} movimentos</small></span>${transferMoney(out)}</div><div><span>Sem par único<small>${b.unmatched.length} movimentos</small></span>${transferMoney(un)}</div></div><p class="muted">A soma das duas últimas linhas explica a diferença. A busca usa todo o histórico importado, inclusive fora do período, e não altera classificações.</p><details class="transfersection" open><summary><b>Investigar sem par único (${b.unmatched.length})</b></summary>${b.unmatched.slice().sort((a,b)=>Math.abs(b.cents)-Math.abs(a.cents)).map(x=>{
    let alt=b.candidates.get(x.key)||[],other=transferCandidates(x,candidatesOther,transferWindow),label=alt.length?'Par ambíguo ou não exclusivo':other.length?'Possível contrapartida com outra classificação':'Nenhuma contrapartida exata localizada';
    return `<div class="transferissue">${transferLine(x,indices)}<small class="auditflag">${esc(label)}</small>${alt.length||other.length?`<details class="transfercandidates"><summary>Ver possíveis contrapartidas (${alt.length+other.length})</summary>${[...alt,...other].map(y=>transferLine(y,indices,false)).join('')}</details>`:''}</div>`
  }).join('')||'<p>Sem pendências de correspondência neste filtro.</p>'}</details><details class="transfersection"><summary><b>Por dia · pendências e fora do filtro</b></summary>${transferGroupTable([...b.unmatched,...b.outside],'day',indices)}</details><details class="transfersection"><summary><b>Por conta · pendências e fora do filtro</b></summary>${transferGroupTable([...b.unmatched,...b.outside],'account',indices)}</details><details class="transfersection"><summary><b>Contrapartidas fora do filtro (${b.outside.length})</b></summary>${b.outside.map(x=>`<div class="transferissue">${transferLine(x,indices)}<small>Contrapartida sugerida fora da seleção</small>${transferLine(b.pairs.get(x.key),indices,false)}</div>`).join('')||'<p>Nenhuma.</p>'}</details><details class="transfersection"><summary><b>Pares sugeridos (${pairs.length})</b></summary>${pairs.map(x=>`<div class="transferissue">${transferLine(x,indices)}<small>↕ Contrapartida sugerida</small>${transferLine(b.pairs.get(x.key),indices)}<small>Diferença do par: R$ 0,00</small></div>`).join('')||'<p>Nenhum par único localizado.</p>'}</details></section>`;
}
function auditResults(a){
  let rows=auditFiltered(a);
  auditVisible=rows;
  let keys=new Set(rows.map(x=>x.key));
  auditSelection=new Set([...auditSelection].filter(k=>keys.has(k)));
  let total=auditTotals(rows),done=rows.filter(auditReviewed).length,rec=reconciliation(),groups=new Map();
  for(let [i,x] of rows.entries()){if(!groups.has(x.nature))groups.set(x.nature,[]);groups.get(x.nature).push([i,x]);}
  let count=auditSelection.size;
  return `<div class="auditsummary"><small>VOLUME FINANCEIRO · ${rows.length} LANÇAMENTOS</small><h2>${money((total.in+total.out)/100)}</h2><div class="auditgrid"><div><small>Entradas</small><b class="finpositive">+ ${money(total.in/100)}</b></div><div><small>Saídas</small><b class="finnegative">− ${money(total.out/100)}</b></div></div><small>${done} de ${rows.length} conferidos manualmente</small><div class="bar"><i style="width:${rows.length?100*done/rows.length:0}%"></i></div></div>${auditFilter.nature==='Transferência'?transferPanel(rows):rows.some(x=>x.nature==='Transferência')?`<button class="wide" onclick="auditFilter.nature='Transferência';auditSelection.clear();render()">Investigar transferências →</button>`:''}<div class="auditactions"><label class="groupCheck"><input type="checkbox" ${rows.length&&count===rows.length?'checked':''} onchange="auditSelectAll(this.checked)"> Selecionar todos (${rows.length})</label><small>${count} selecionados</small><div class="auditgrid"><button class="primary" ${count?'':'disabled'} onclick="auditEdit()">Reclassificar</button><button ${count?'':'disabled'} onclick="auditMark(true)">Marcar conferidos</button><button ${count?'':'disabled'} onclick="auditMark(false)">Reabrir revisão</button><button ${auditUndoState?'':'disabled'} onclick="auditUndo()">Desfazer última ação</button></div></div>${[...groups].map(([name,g])=>{
    let t=auditTotals(g.map(([,x])=>x)),ids=g.map(([i])=>i);
    return `<div class="auditgroup"><div class="auditgrouphead"><label class="groupCheck"><input type="checkbox" ${g.every(([,x])=>auditSelection.has(x.key))?'checked':''} onchange="auditSelect(${JSON.stringify(ids)},this.checked)"><b>${esc(name)}</b></label><small>${g.length} lançamentos · ${money((t.in+t.out)/100)}</small></div>${g.map(([i,x])=>`<div class="auditrow"><input type="checkbox" aria-label="Selecionar lançamento" ${auditSelection.has(x.key)?'checked':''} onchange="auditSelect([${i}],this.checked)"><div class="auditbody"><div class="auditline"><b>${esc(x.desc.toLocaleUpperCase('pt-BR'))}</b><strong class="${financialColor(x.cents)}">${money(x.cents/100)}</strong></div><small>${esc(x.date.split('-').reverse().join('/'))} · ${esc(x.bank)} · ${esc(x.cat)}</small><div class="metachips"><span>${x.source==='bank'?'Extrato':x.source==='card'?'Fatura':'Manual'}</span><span>${auditReviewed(x)?'✓ Conferido':'Pendente'}</span></div>${auditFlags(x,rec).map(v=>`<small class="auditflag">${esc(v)}</small>`).join('')}<div class="auditrowactions"><button onclick="auditEdit(${i})">Reclassificar</button><button onclick="auditMark(${!auditReviewed(x)},${i})">${auditReviewed(x)?'Reabrir':'Conferir'}</button><button onclick="auditOriginal(${i})">Original</button></div></div></div>`).join('')}</div>`
  }).join('')||'<p>Nenhuma movimentação encontrada.</p>'}`;
}
function auditSelect(ids,on){
  for(let i of ids){let x=auditVisible[i];if(x)on?auditSelection.add(x.key):auditSelection.delete(x.key);}
  auditRefresh();
}
function auditSelectAll(on){auditSelection=new Set(on?auditVisible.map(x=>x.key):[]);auditRefresh();}
function auditTargets(i){
  return i===undefined?auditVisible.filter(x=>auditSelection.has(x.key)):[auditVisible[i]].filter(Boolean);
}
function auditOriginal(i){
  let x=auditVisible[i];
  if(x)alert(`${x.raw}\n${x.date} · ${money(x.cents/100)}\n${x.kind} · ${x.cat}`);
}
function auditCurrent(targets){
  let map=new Map(auditSourceRows().map(x=>[x.key,x]));
  return targets.every(x=>map.get(x.key)?.r===x.r&&auditSignature(map.get(x.key))===auditSignature(x));
}
async function auditSave(next){
  if(auditBusy)return false;
  auditBusy=true;
  let old=JSON.stringify(data);
  try{
    if(!await importSave(next,false))return false;
    auditUndoState={old,after:JSON.stringify(next)};
    auditSelection.clear();
    render();
    return true;
  }finally{auditBusy=false;}
}
async function auditMark(done,i){
  if(auditBusy)return;
  let targets=auditTargets(i);
  if(!targets.length||!auditCurrent(targets))return;
  let map={...data.auditReviewed};
  for(let x of targets){if(done)map[x.key]=auditSignature(x);else delete map[x.key];}
  await auditSave({...data,auditReviewed:map});
}
async function auditUndo(){
  let u=auditUndoState;
  if(!u||auditBusy)return;
  if(JSON.stringify(data)!==u.after)return alert('Houve outras alterações. Não é seguro desfazer esta ação.');
  if(!confirm('Desfazer a última ação de auditoria?'))return;
  auditBusy=true;
  try{
    if(await importSave(JSON.parse(u.old),false)){auditUndoState=null;auditSelection.clear();render();}
  }finally{auditBusy=false;}
}
function auditEdit(i,explicit=null,onSaved=null){
  let targets=explicit||auditTargets(i);
  if(!targets.length||auditBusy)return;
  let bankOnly=targets.every(x=>x.source==='bank'),d=document.createElement('dialog');
  d.className='metadialog auditdialog';
  let opts=['',...cats.slice().sort((a,b)=>a.localeCompare(b,'pt-BR'))].map(c=>`<option value="${esc(c)}">${esc(c||'Manter atual')}${c&&catInfo(c).type==='neutral'?' · sem resultado':''}</option>`).join('');
  d.innerHTML=`<h2 tabindex="-1">Reclassificar ${targets.length} lançamento(s)</h2><p>${targets.length===1?esc(targets[0].desc):'Somente a seleção atual será alterada.'}</p>${bankOnly?`<label>Natureza financeira<select id="auditKind"><option value="">Manter atual</option>${bankKinds.map(k=>`<option>${esc(k)}</option>`).join('')}</select></label>`:'<p>Seleção contém fatura ou lançamento manual: somente categoria pode ser alterada. Para alterar a natureza bancária, selecione apenas extratos.</p>'}<label>Categoria<select id="auditCat">${opts}</select></label><p id="auditHint">Escolha os campos que deseja alterar. Valores e datas serão preservados.</p><label class="groupCheck"><input type="checkbox" id="auditDone" checked> Marcar como conferido se continuar sem resultado</label><div class="auditgrid"><button id="auditCancel">Cancelar</button><button class="primary" id="auditApply">Salvar</button></div>`;
  document.body.append(d);
  d.onclose=()=>d.remove();
  d.querySelector('#auditCancel').onclick=()=>d.close();
  d.querySelector('#auditApply').onclick=async()=>{
    if(auditBusy)return;
    let kind=d.querySelector('#auditKind')?.value||'',cat=d.querySelector('#auditCat').value;
    if(!kind&&!cat)return alert('Escolha natureza ou categoria.');
    if(!auditCurrent(targets))return alert('Os registros mudaram. Reabra a seleção.');
    let changes=[];
    for(let x of targets){
      let k=kind||x.kind,c=cat||x.cat;
      if(x.source==='bank'&&kind&&!cat){
        if(k==='Transferência')c='Contas próprias';else if(k==='Pagamento de cartão')c='Cartões de crédito';else if(k==='Investimento')c='Investimentos';else if(['Receita','Despesa','Reembolso'].includes(k)&&catInfo(c).type==='neutral')c='Outros';
      }
      if(x.source==='bank'&&((k==='Receita'&&x.cents<=0)||(k==='Despesa'&&x.cents>=0)||(k==='Reembolso'&&x.cents<=0)))return alert('A natureza escolhida é incompatível com a direção de um ou mais lançamentos. Separe entradas e saídas.');
      if(x.source==='bank'&&kind&&['Receita','Despesa','Reembolso'].includes(k)&&catInfo(c).type==='neutral')return alert('Escolha uma categoria que impacte o resultado.');
      changes.push({x,k,c});
    }
    let enters=changes.filter(({x,k,c})=>catInfo(c).type!=='neutral'&&(x.source!=='bank'||['Receita','Despesa','Reembolso'].includes(k))),delta=enters.reduce((s,{x})=>s+x.cents,0);
    if(!confirm(`${changes.length} lançamento(s) serão atualizados. ${enters.length} ficarão elegíveis ao resultado (efeito líquido bruto dos registros, antes do motor de parcelamentos: ${money(delta/100)}). Confirmar?`))return;
    let bank=[...(data.bank||[])],tx=[...data.tx],bills=[...(data.bills||[])],labels={...data.bankLabels},review={...data.auditReviewed},categories=new Set(data.categories||[]);
    for(let {x,k,c} of changes){
      categories.add(c);
      delete review[x.key];
      let r={...x.r,cat:c};
      if(x.source==='bank'){
        r={...r,kind:k,manual:k!=='Revisar',smart:false,smartProtected:true};
        bank[x.i]=r;
        let id=bankIdentity(r);
        if(bank.filter(a=>bankIdentity(a)===id).length===1)labels[id]={cat:c,kind:k,manual:r.manual,smartProtected:true,smartKey:smartKey(r)};
      }else if(x.source==='manual')tx[x.i]=r;else{let b=bills[x.i];bills[x.i]={...b,rows:b.rows.map((a,j)=>j===x.j?{...r,manual:true}:a)};}
      if(d.querySelector('#auditDone').checked)review[x.key]=auditSignature({...x,r,cat:c,kind:k});
    }
    let next={...data,bank,tx,bills,bankLabels:labels,auditReviewed:review,categories:[...categories]};
    if(await auditSave(next)){d.close();if(onSaved)onSaved()}
  };
  d.showModal();
  d.querySelector('h2').focus({preventScroll:true});
}
$('theme').onclick=()=>{data.dark=!data.dark;save()};
$('month').onchange=render;
window.addEventListener("DOMContentLoaded",()=>monoPrivacyBoot());
if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').then(watchUpdate).catch(()=>{});
