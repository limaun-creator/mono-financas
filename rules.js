function smartKey(r){
  let detail=normRule(r.detail||String(r.desc||'').split(' — ').slice(1).join(' — '));
  if(!detail)return '';
  let base=normRule(r.baseDesc||String(r.desc).split(' — ')[0]);
  let family=/PIX/.test(base)?'PIX':base;
  return JSON.stringify([family,r.c>0?'in':'out',detail])
}
function bankPending(r){
  return r.kind==='Revisar'||(!r.manual&&!r.smart&&(!r.cat||r.cat==='Outros')&&['Despesa','Receita','Reembolso'].includes(r.kind))
}
function bankPeriod(){
  let m=$('month').value;
  return (data.bank||[]).filter(r=>(!bankAccountFilter||bankAcct(r)===bankAccountFilter)&&(bankScope==='all'||r.date.startsWith(bankScope==='year'?m.slice(0,4):m)))
}
let batchSelected=new Set(),bankOrder='similar';
function similarCounts(rows){
  let m=new Map();
  for(let r of rows){let k=smartKey(r);if(k&&bankPending(r)&&!r.smartProtected)m.set(k,(m.get(k)||0)+1)}
  return m
}
function similarCount(r,m){return Math.max(0,(m.get(smartKey(r))||0)-(bankPending(r)&&!r.smartProtected?1:0))}
function batchToggle(i,checked){
  let r=data.bank[i];
  if(!r||r.smartProtected)return;
  if(checked)batchSelected.add(r.key);else batchSelected.delete(r.key);
  render()
}
function batchOpen(){
  let rows=data.bank.filter(r=>batchSelected.has(r.key)&&!r.smartProtected);
  if(!rows.length)return alert('Selecione movimentações.');
  smartDialog(`<h2>Classificar seleção</h2><p>${rows.length} movimentações selecionadas. Nenhuma regra de fornecedor será alterada.</p><label>Natureza<select id="batchKind">${bankKinds.map(x=>`<option ${x==='Despesa'?'selected':''}>${esc(x)}</option>`).join('')}</select></label><label>Categoria<select id="batchCat">${cats.map(x=>`<option>${esc(x)}</option>`).join('')}</select></label><div style="max-height:35vh;overflow:auto">${rows.map(r=>`<div class="line"><span>${esc(r.desc)}<br><small>${esc(r.date)} · ${esc(r.cat)}</small></span><b>${money((r.c-r.b)/100)}</b></div>`).join('')}</div><button class="primary wide" onclick="batchCommit()">Confirmar ${rows.length} movimentações</button>`)
}
async function batchCommit(){
  if(smartBusy)return;
  let kind=$('batchKind').value,cat=$('batchCat').value,before=[],rules=data.smartRules||[],labels={...(data.bankLabels||{})};
  let bank=data.bank.map(x=>{
    if(!batchSelected.has(x.key)||x.smartProtected)return x;
    let y={...x,kind,cat,manual:kind!=='Revisar',smart:false};
    before.push({key:x.key,old:x,after:y});
    return y
  });
  if(!before.length)return;
  if(before.some(b=>kind==='Despesa'&&b.after.c>0||kind==='Receita'&&b.after.b>0)&&!confirm('A seleção contém créditos/débitos incompatíveis com a natureza escolhida. Continuar?'))return;
  for(let b of before){
    let k=bankIdentity(b.after);
    if(bank.filter(x=>bankIdentity(x)===k).length===1)labels[k]={cat,kind,manual:b.after.manual,smartProtected:b.after.smartProtected,smartKey:smartKey(b.after)}
  }
  let next={...data,bank,bankLabels:labels,smartHistory:[...(data.smartHistory||[]),{date:new Date().toISOString(),name:'Seleção manual',kind,cat,count:before.length}],smartUndo:{rows:before,rules,afterRules:rules,labels:data.bankLabels||{},afterLabels:labels}};
  smartBusy=true;
  try{
    if(await importSave(next,false)){
      batchSelected.clear();
      $('smartDialog').close();
      render();
      alert(`${before.length} movimentações atualizadas.`)
    }
  }finally{smartBusy=false}
}
function bankUI(){
  if(bankPreview)return legacyBankUI();
  let a=bankPeriod(),all=data.bank||[],pending=a.filter(bankPending),t=bankTotals(a),q=normRule(bankSearch),visible=a.filter(r=>(bankFilter==='all'||bankPending(r)===(bankFilter==='pending'))&&(!q||normRule(r.desc+' '+r.date+' '+money((r.c-r.b)/100)).includes(q)));
  let counts=similarCounts(all);
  batchSelected=new Set([...batchSelected].filter(k=>all.some(r=>r.key===k&&!r.smartProtected)));
  visible.sort((x,y)=>(bankOrder==='similar'?similarCount(y,counts)-similarCount(x,counts):0)||y.date.localeCompare(x.date));
  let last=all.slice().sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
  return `<section><h2>Contas · Bancos</h2>${ofxPanel()}<input id="bankImportFile" type="file" hidden multiple onchange="readUnifiedBank(this)"><p id="bankstatus"></p><div id="bankcat" hidden>${reaction('work','Lendo seu extrato...','Processamento local.')}</div></section><section><h2>Movimentações bancárias</h2><div class="subnav">${[['month','Mês'],['year','Ano'],['all','Histórico']].map(([v,l])=>`<button class="${bankScope===v?'active':''}" onclick="bankScope='${v}';render()">${l}</button>`).join('')}<button onclick="$('month').value=today().slice(0,7);bankScope='month';render()">Hoje</button></div><p>${a.length} registros · ${all.length} no histórico</p><div class="line">Créditos <b>${money(t.c/100)}</b></div><div class="line">Débitos <b>${money(t.b/100)}</b></div>${!a.length&&all.length?'<p>Há registros em outros períodos. Selecione Histórico.</p>':''}<p>${a.length-pending.length} classificadas · ${pending.length} pendentes</p><div class="bar"><i style="width:${a.length?100*(a.length-pending.length)/a.length:0}%"></i></div><div class="subnav">${[['pending','Pendentes',pending.length],['done','Classificadas',a.length-pending.length],['all','Todas',a.length]].map(([v,l,n])=>`<button class="${bankFilter===v?'active':''}" onclick="bankFilter='${v}';render()">${l} (${n})</button>`).join('')}</div><input class="wide" placeholder="Buscar descrição ou valor" value="${esc(bankSearch)}" onchange="bankSearch=this.value;render()"><button class="wide" onclick="smartGroups()">Sugestões por fornecedor</button><label>Ordenar<select onchange="bankOrder=this.value;render()"><option value="similar" ${bankOrder==='similar'?'selected':''}>Mais similares pendentes</option><option value="date" ${bankOrder==='date'?'selected':''}>Mais recentes</option></select></label><p>Similares pendentes em todo o histórico, sem contar a própria movimentação.</p><button class="wide" onclick="batchOpen()" ${batchSelected.size?'':'disabled'}>Classificar seleção (${batchSelected.size})</button><button class="wide" onclick="batchSelected.clear();render()">Limpar seleção</button>${visible.map(r=>monoCard(r.date,r.cat,r.detail||r.desc,[r.cat,walletInstitution(r),r.kind].join(' · '),money((r.c-r.b)/100),`<label><input type="checkbox" ${batchSelected.has(r.key)?'checked':''} ${r.smartProtected?'disabled':''} onchange="batchToggle(${all.indexOf(r)},this.checked)"> Selecionar</label><button onclick="smartOpen(${all.indexOf(r)})">${bankPending(r)?'Classificar':'Editar'}</button>`,similarCount(r,counts)?`<small>${similarCount(r,counts)} similares pendentes</small>`:'')).join('')||'<p>Nenhuma movimentação neste filtro.</p>'}</section><section><h2>Aprendizado</h2><button class="wide" onclick="smartOwners()">Titularidade e contas próprias</button><button class="wide" onclick="smartManage()">Gerenciar regras inteligentes</button><button class="wide" onclick="smartHistoryUI()">Histórico de classificações</button><button class="wide" onclick="smartUndo()">Desfazer última classificação em massa</button></section>`
}
function smartDialog(html){
  let d=$('smartDialog');
  if(!d.open)d.showModal();
  d.innerHTML=html+'<button class="wide" onclick="$(\'smartDialog\').close()">Fechar</button>'
}
function smartOpen(i){
  let r=data.bank[i];
  if(!r)return;
  smartSeed=i;
  let k=smartKey(r),matches=k?data.bank.map((x,j)=>({x,j})).filter(({x,j})=>j!==i&&smartKey(x)===k&&!x.smartProtected):[];
  let own=(data.owners||[]).some(x=>normRule(x)===normRule(r.detail));
  let kind=own?'Transferência':r.kind==='Revisar'?(r.c?'Receita':'Despesa'):r.kind,cat=own?'Contas próprias':r.cat;
  smartDialog(`<h2>Classificar / reclassificar movimentação</h2><p>${esc(r.desc)} · ${money((r.c-r.b)/100)}</p><label>Natureza<select id="smartKind">${bankKinds.map(x=>`<option ${x===kind?'selected':''}>${x}</option>`).join('')}</select></label><label>Categoria<select id="smartCat">${[...new Set([...cats,'Contas próprias',cat])].map(x=>`<option ${x===cat?'selected':''}>${esc(x)}</option>`).join('')}</select></label><label><span><input type="checkbox" id="smartProtect" ${r.smartProtected?'checked':''}> Proteger esta classificação individual</span></label><h3>${matches.length} similares no histórico</h3><p>Inclui pendentes e classificadas. ${k?data.bank.filter((x,j)=>j!==i&&smartKey(x)===k&&x.smartProtected).length:0} protegidas (excluídas).</p>${matches.length?'<button onclick="document.querySelectorAll(\'.smartCheck\').forEach(x=>x.checked=true)">Selecionar todas</button><button onclick="document.querySelectorAll(\'.smartCheck\').forEach(x=>x.checked=false)">Desmarcar</button>':''}<div style="max-height:32vh;overflow:auto">${matches.map(({x,j})=>`<label class="line"><span><input type="checkbox" class="smartCheck" value="${j}" checked> ${esc(x.desc)}<br><small>${x.date.split('-').reverse().join('/')} · ${esc(x.kind)} · ${esc(x.cat)}</small></span><b class="amount">${money((x.c-x.b)/100)}</b></label>`).join('')}</div>${k?'<label><span><input type="checkbox" id="smartLearn" checked> Aprender para futuras importações</span></label>':'<p>Sem destinatário identificado: regra automática indisponível.</p>'}<button class="primary wide" onclick="smartCommit()">Confirmar classificação</button><button class="wide" onclick="smartDelete()">Excluir movimentação</button>`)
}
async function smartCommit(){
  if(smartBusy)return;
  let r=data.bank[smartSeed];
  if(!r)return;
  let kind=$('smartKind').value,cat=$('smartCat').value,k=smartKey(r),ids=new Set([smartSeed,...Array.from(document.querySelectorAll('.smartCheck:checked'),x=>Number(x.value))]);
  let before=[],rules=data.smartRules||[],nextRules=rules;
  if(k&&$('smartLearn')?.checked&&kind!=='Revisar')nextRules=[...rules.filter(x=>x.key!==k),{key:k,name:r.detail||r.desc,kind,cat}];
  let bank=data.bank.map((x,i)=>{
    if(!ids.has(i)||i!==smartSeed&&(!k||smartKey(x)!==k||x.smartProtected))return x;
    let y={...x,kind,cat,manual:kind!=='Revisar',smart:false,smartProtected:i===smartSeed?!!$('smartProtect')?.checked:!!x.smartProtected};
    before.push({key:x.key,old:x,after:y});
    return y
  });
  let labels={...(data.bankLabels||{})};
  for(let b of before){
    let id=bankIdentity(b.after);
    if(bank.filter(x=>bankIdentity(x)===id).length===1)labels[id]={cat:b.after.cat,kind:b.after.kind,manual:b.after.manual,smartProtected:b.after.smartProtected,smartKey:k}
  }
  let log=[...(data.smartHistory||[]),{date:new Date().toISOString(),name:r.detail||r.desc,kind,cat,count:before.length}];
  let next={...data,bank,bankLabels:labels,smartHistory:log,smartRules:nextRules,smartUndo:{rows:before,rules,afterRules:nextRules,labels:data.bankLabels||{},afterLabels:labels},categories:[...new Set([...(data.categories||[]),cat])]};
  smartBusy=true;
  try{
    if(await importSave(next,false)){$('smartDialog').close();render();alert(`${before.length} movimentações atualizadas.`)}
  }finally{smartBusy=false}
}
async function smartUndo(){
  let u=data.smartUndo;
  if(!u)return alert('Nenhuma classificação para desfazer.');
  if(!confirm('Desfazer a última classificação? Alterações posteriores serão preservadas.'))return;
  let bank=data.bank.map(r=>{
    let x=u.rows.find(x=>x.key===r.key&&JSON.stringify(x.after)===JSON.stringify(r));
    return x?x.old:r
  });
  let rules=JSON.stringify(data.smartRules)===JSON.stringify(u.afterRules)?u.rules:data.smartRules;
  if(await importSave({...data,bank,smartRules:rules,bankLabels:u.afterLabels&&JSON.stringify(data.bankLabels)===JSON.stringify(u.afterLabels)?u.labels:data.bankLabels,smartHistory:[...(data.smartHistory||[]),{date:new Date().toISOString(),name:"Desfazer classificação",count:u.rows.length}],smartUndo:null},false))render()
}
async function smartDelete(){
  let r=data.bank[smartSeed];
  if(!r||!confirm('Excluir esta movimentação?'))return;
  if(await importSave({...data,bank:data.bank.filter(x=>x!==r),bankLabels:rememberBank(data,[r])},true)){$('smartDialog').close();render()}
}
function smartGroups(){
  let g=new Map();
  data.bank.forEach((r,i)=>{let k=smartKey(r);if(k&&bankPending(r)&&!r.manual){let a=g.get(k)||[];a.push(i);g.set(k,a)}});
  smartDialog('<h2>Sugestões por fornecedor</h2>'+[...g.values()].sort((a,b)=>b.length-a.length).map(a=>`<div class="line"><span>${esc(data.bank[a[0]].detail||data.bank[a[0]].desc)}<br><small>${a.length} pendentes</small></span><button onclick="smartOpen(${a[0]})">Revisar</button></div>`).join(''))
}
function smartOwners(){
  smartDialog('<h2>Titularidade</h2><p>Cadastre nomes exatos exibidos no extrato. A transferência será sugerida para confirmação.</p>'+ (data.owners||[]).map((x,i)=>`<div class="line">${esc(x)}<button onclick="smartOwnerRemove(${i})">Excluir</button></div>`).join('')+'<input id="ownerName" class="wide" placeholder="Nome conforme extrato"><button class="wide" onclick="smartOwnerAdd()">Adicionar titular</button>')
}
async function smartOwnerAdd(){
  let n=$('ownerName').value.trim();
  if(n&&await importSave({...data,owners:[...new Set([...(data.owners||[]),n])]},false))smartOwners()
}
async function smartOwnerRemove(i){
  if(await importSave({...data,owners:(data.owners||[]).filter((_,j)=>i!==j)},false))smartOwners()
}
function smartHistoryUI(){
  smartDialog('<h2>Histórico de classificações</h2>'+(data.smartHistory||[]).slice().reverse().map(x=>`<div class="line"><span>${esc(x.name)}<br><small>${esc(x.kind||'')} ${esc(x.cat||'')} · ${new Date(x.date).toLocaleString('pt-BR')}</small></span><b>${x.count}</b></div>`).join(''))
}
function smartManage(){
  smartDialog('<h2>Regras inteligentes</h2>'+ (data.smartRules||[]).map((r,i)=>`<div class="line"><span>${esc(r.name)}<br><small>${esc(r.kind)} · ${esc(r.cat)}</small></span><button onclick="smartRuleEdit(${i})">Editar / reaplicar</button><button onclick="smartRuleRemove(${i})">Excluir</button></div>`).join('')+'<p>Para alterar uma regra, classifique novamente uma movimentação e confirme o aprendizado.</p>')
}
function smartRuleEdit(i){
  let rule=(data.smartRules||[])[i];
  if(!rule)return;
  let j=data.bank.findIndex(x=>smartKey(x)===rule.key&&!x.smartProtected);
  if(j<0)return alert('Nenhuma movimentação não protegida disponível para reaplicar esta regra.');
  smartOpen(j);
  $('smartKind').value=rule.kind;
  $('smartCat').value=rule.cat;
}
async function smartRuleRemove(i){
  if(await importSave({...data,smartRules:(data.smartRules||[]).filter((_,j)=>i!==j)},false))smartManage()
}
function cardLabel(c){
  return c.startsWith('NU ')?'Nubank '+c.slice(-4):c.startsWith('ST ')?'Santander '+c.slice(3):c.startsWith('BR ')?'Bradesco '+c.slice(3):c.startsWith('MP ')?'Mercado Pago '+c.slice(3):'Itaú '+c
}
function dateBr(d){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d||''))return d||'';
  let[y,m,dd]=d.split('-');
  return `${dd}/${m}/${y}`
}
function monthYearLabel(d){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d||''))return d||'';
  let x=new Date(d+'T12:00:00');
  let label=x.toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
  return label.charAt(0).toUpperCase()+label.slice(1)
}
function billDisplayLabel(b){return `${cardLabel(b.card)} · ${monthYearLabel(b.date)}`}
function billDisplayMeta(b){return `${b.advance?'Antecipação / ajuste financeiro · ':''}Vencimento ${dateBr(b.date)}`}
function reconPaymentName(desc=''){
  let n=normRule(desc).replace(/[^A-Z0-9]/g,'');
  if(/PAGAMENTOCARTAOCREDITO/.test(n))return 'Pagamento de cartão de crédito';
  if(/DEBITOAUTFATCARTAO|DEBITOAUTOMATICODEFATURA|DEBITOAUTFAT/.test(n))return 'Débito automático de fatura';
  if(/PIXQRCODEESTATICO/.test(n)&&/NUPAGAMENTOS/.test(n))return 'Pix para Nu Pagamentos';
  if(/PAGAMENTOCOMPIXENVIADO/.test(n))return 'Pagamento com Pix enviado';
  if(/PIXRECEBIDO/.test(n))return 'Pix recebido';
  let t=(desc||'').toLowerCase().replace(/\s+/g,' ').trim();
  return t? t.replace(/(^|\s|-|\/)([a-zà-ÿ])/g,(m,a,b)=>a+b.toUpperCase()) : desc
}
function reconBillSort(a,b){
  return b.date.localeCompare(a.date)||cardLabel(a.card).localeCompare(cardLabel(b.card),'pt-BR')
}
function parseMP(pages){
  let first=pages[0].join(' '),all=pages.flat().join(' '),due=all.match(/Vencimento:\s*(\d{2})\/(\d{2})\/(\d{4})/i),total=first.match(/Consumos de\s*\d{2}\/\d{2}\s*a\s*\d{2}\/\d{2}\s*R\$\s*([\d.]+,\d{2})/i),card=all.match(/Cartão\s+\w+\s*\[\*+(\d{4})\]/i);
  if(!due||!card)throw Error('Formato Mercado Pago não reconhecido');
  let date=`${due[3]}-${due[2]}-${due[1]}`,rows=[],active=false,movement=false,payments=0,paymentDetails=[],physical=card[1];
  for(let l of pages.slice(1).flat()){
    l=l.replace(/\s+/g,' ').trim();
    if(/^Movimentações na fatura/i.test(l)){movement=true;active=false;continue}
    if(/^Cartão\s+\w+\s*\[/i.test(l)){active=true;movement=false;physical=(l.match(/\[\*+(\d{4})\]/)||[])[1]||physical;continue}
    if(/^Total\s+R\$/i.test(l)||/^Parcele a fatura/i.test(l)){active=false;continue}
    if(!active&&!movement)continue;
    let m=l.match(/^(\d{2})\/(\d{2})\s+(.+?)\s+(-?\s*R\$\s*-?\s*[\d.]+,\d{2})$/);
    if(!m)continue;
    let desc=m[3];
    if(movement&&/pagamento.*fatura/i.test(desc)){
      let amount=Math.abs(br(m[4].replace(/R\$|\s/g,'')));
      payments+=amount;
      paymentDetails.push({date:`${+due[3]-(+m[2]>+due[2]?1:0)}-${m[2]}-${m[1]}`,amount,desc});
      continue;
    }
    if(movement&&!/estorno|reembolso|cr[eé]dito|devolu|cancelamento|ajuste|cashback|desconto/i.test(desc)&&!/^-/ .test(m[4].replace(/R\$|\s/g,'')))continue;
    let part=desc.match(/\s+Parcela\s+(\d+)\s+de\s+(\d+)$/i),n=part?+part[1]:1,count=part?+part[2]:1;
    if(part)desc=desc.slice(0,part.index);
    let y=+due[3]-(+m[2]>+due[2]?1:0);
    let purchase=`${y}-${m[2]}-${m[1]}`,cents=br(m[4].replace(/R\$|\s/g,''));
    if(movement&&/estorno|reembolso|cr[eé]dito|devolu|cancelamento|cashback|desconto/i.test(desc))cents=-Math.abs(cents);
    rows.push({desc,cat:/mercadolivre|aliexpress|firmoo/i.test(desc)?'Compras':/kindle|melimais/i.test(desc)?'Assinaturas':'Outros',purchase,n,count,cents,statementMovement:movement,physicalCard:movement?null:physical});
  }
  let summary=first.match(/Total\s+R\$\s*([\d.]+,\d{2})\s+Pague sua fatura/i);
  let cover=first.match(/Total a pagar\s+Vence em[\s\S]{0,250}?R\$\s*[\d.]+,\d{2}\s+R\$\s*[\d.]+,\d{2}\s+R\$\s*([\d.]+,\d{2})/i);
  let official=first.match(/Total a pagar\s+Vence em[\s\S]{0,180}?R\$\s*([\d.]+,\d{2})\s+\d{2}\/\d{2}\/\d{4}/i);
  if(!official&&!summary&&!total)throw Error("Total da fatura não reconhecido");
  let target=br(official?official[1]:summary?summary[1]:total[1]);
  let purchases=rows.filter(r=>!r.statementMovement),sum=rs=>rs.reduce((v,r)=>v+r.cents,0);
  let prev=first.match(/Total da fatura de\s+[^\d]+?R\$\s*([\d.]+,\d{2})/i),adjustment=0;
  if(prev){adjustment=br(prev[1])-payments;}
  if(sum(rows)+adjustment!==target&&sum(purchases)===target&&rows.filter(r=>r.statementMovement).every(r=>r.cents<0)){rows=purchases;adjustment=0;}
  let subt={};
  for(let r of purchases)subt[r.physicalCard]=(subt[r.physicalCard]||0)+r.cents;
  let main=Object.keys(subt).sort((a,b)=>subt[b]-subt[a])[0]||card[1];
  return {date,card:'MP '+main,total:target,rows,financialAdjustment:adjustment,paymentDetails};
}
function billAllowed(b){
  return b.rows.length>0&&Number.isSafeInteger(b.total)&&Number.isSafeInteger(billExtracted(b))&&Math.abs(b.total-billExtracted(b))<=1;
}
function billReport(b){
  return ['Vencimento: '+b.date,'Total informado (centavos): '+b.total,'Total extraído (centavos): '+billExtracted(b),'Diferença (centavos): '+(b.total-billExtracted(b)),...(b.paymentDetails||[]).map(p=>'Pagamento: '+p.date+' | '+p.amount+' centavos'+((b.advancePayments||[]).includes(p)?' | antecipação sugerida':'')),...b.rows.map((r,i)=>'Linha '+(i+1)+': '+r.purchase+' | '+r.n+'/'+r.count+' | '+r.cents+' centavos')].join('\n');
}
function billExtracted(b){return b.rows.reduce((s,r)=>s+r.cents,0)+(b.financialAdjustment||0);}
let billQueue=[],billErrors=[],billBusy=false;
async function readBill(input){
  if(billBusy)return;
  let files=Array.from(input.files);
  if(!files.length)return;
  if(preview&&!confirm('Descartar a revisão atual e iniciar novo lote?'))return;
  billBusy=true;
  billQueue=[];
  billErrors=[];
  preview=null;
  input.disabled=true;
  try{
    for(let f of files){
      try{
        window.monoDiagnostic="";
        let b=await readOneBill(f);
        if(b){b.diagnostic=billReport(b);billQueue.push(b)}
      }catch(e){billErrors.push(f.name+': '+e.message)}
    }
  }finally{billBusy=false;nextBill();}
}
function nextBill(){
  preview=billQueue.shift()||null;
  window.monoDiagnostic=preview?.diagnostic||'';
  render();
  if(!preview&&billErrors.length){alert('Arquivos não lidos:\n'+billErrors.join('\n'));billErrors=[];}
}
function skipBill(){nextBill()}
function batchUI(){
  return `<p>${billQueue.length} fatura(s) restante(s) na fila. Confirme ou pule cada uma.</p>`
}
let bankAccountFilter='',ofxDraft=null;
function parseOFX(text){
  const tag=(s,k)=>(s.match(new RegExp('<'+k+'>\\s*([^<\\r\\n]+)','i'))||[])[1]?.trim()||'';
  const date=x=>{
    if(!/^\d{8}/.test(x))throw Error('Data OFX inválida');
    return x.slice(0,4)+'-'+x.slice(4,6)+'-'+x.slice(6,8)
  };
  const cents=x=>{
    if(!/^-?\d+(?:\.\d{1,2})?$/.test(x))throw Error('Valor OFX inválido');
    return Math.round(Number(x)*100)
  };
  if(tag(text,'CURDEF')!=='BRL'||!/<STMTRS>/i.test(text))throw Error('OFX bancário em BRL necessário');
  let bank=tag(text,'BANKID'),id=tag(text,'ACCTID');
  if(!bank||!id)throw Error('Conta OFX não identificada');
  let institution=Number(bank)===260?'Nubank':tag(text,'ORG')||'Banco '+bank,account='OFX|'+Number(bank)+'|'+tag(text,'BRANCHID')+'|'+id,start=date(tag(text,'DTSTART')),end=date(tag(text,'DTEND')),ledger=text.match(/<LEDGERBAL>([\s\S]*?)<\/LEDGERBAL>/i)?.[1]||'',balance=cents(tag(ledger,'BALAMT')),asof=date(tag(ledger,'DTASOF')),rows=[],seen=new Set();
  for(let m of text.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi)){
    let t=m[1],fitid=tag(t,'FITID'),d=date(tag(t,'DTPOSTED')),v=cents(tag(t,'TRNAMT')),memo=tag(t,'MEMO')||tag(t,'NAME');
    if(!fitid||seen.has(fitid)||d<start||d>end||!v)throw Error('Transação OFX inválida ou repetida');
    seen.add(fitid);
    let parts=memo.split(' - '),base=parts[0],detail=parts[1]||'',pix=/pix/i.test(base),investment=/aplica[çc][ãa]o|resgate/i.test(base),kind=investment?'Investimento':'Revisar',cat=investment?'Investimentos':'Outros';
    if(detail&&/^[\d•.* -]+$/.test(detail))detail='';
    let c=Math.max(v,0),b=Math.max(-v,0),key=JSON.stringify([account,d,fitid,c,b])+'|1';
    rows.push({account,institution,date:d,doc:fitid,fitid,key,c,b,baseDesc:pix?(v>0?'PIX RECEBIDO':'PIX ENVIADO'):base,detail,desc:detail?base+' — '+detail:base,kind,cat,pix,ofx:true,transactionType:tag(t,'TRNTYPE')});
  }
  if((text.match(/<STMTTRN>/gi)||[]).length!==rows.length)throw Error('OFX incompleto');
  let running=balance-rows.reduce((n,r)=>n+r.c-r.b,0),opening=running;
  for(let r of rows){running+=r.c-r.b;r.balance=running}
  return {account,institution,start,end,asof,balance,opening,rows};
}
function latestBankPositions(source=data.bank||[],snapshots=data.bankSnapshots||[]){
  let accounts=new Map();
  function put(k,x){
    let p=accounts.get(k),valid=Number.isFinite(x.balance),oldValid=p&&Number.isFinite(p.balance);
    if(!p||(valid&&!oldValid)||(valid===!!oldValid&&x.date>=p.date))accounts.set(k,x)
  }
  for(let r of source)put(bankAcct(r),{name:walletInstitution(r),date:r.date,balance:r.balance});
  for(let x of snapshots)put(x.account,{name:x.institution,date:x.asof,balance:x.balance});
  return accounts
}
function bankPositionDate(x){
  return esc(/^\d{4}-\d{2}-\d{2}$/.test(x.date)?x.date.split('-').reverse().join('/'):x.date)+(x.date>localPositionToday()?' · ⚠ Data futura':'')
}
function localPositionToday(){
  let d=new Date();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')
}
function bankDisplayDate(d){return /^\d{4}-\d{2}-\d{2}$/.test(d||'')?d.split('-').reverse().join('/'):String(d||'—')}
function ofxPanel(){
  let snapshots=data.bankSnapshots||[],accounts=latestBankPositions(),ordered=[...accounts].sort((a,b)=>String(a[1].name).localeCompare(String(b[1].name),'pt-BR',{numeric:true,sensitivity:'base'})||a[0].localeCompare(b[0])),known=ordered.filter(([k,x])=>Number.isFinite(x.balance)),total=known.reduce((n,[k,x])=>n+x.balance,0),warnings=snapshots.filter(x=>x.warning);
  return `<div class="bankOverview"><small>SALDO CONSOLIDADO · CONTAS</small><strong>${money(total/100)}</strong><small>${known.length} de ${ordered.length} contas com saldo informado · últimas posições importadas</small></div><div class="bankList">${ordered.map(([k,x])=>{
    let valid=Number.isFinite(x.balance),future=x.date>localPositionToday(),days=Math.round((Date.parse(localPositionToday())-Date.parse(x.date))/86400000);
    return `<article class="bankPosition"><div class="bankIdentity"><span class="bankInitial">${esc(String(x.name||'?').slice(0,2).toUpperCase())}</span><div><b>${esc(String(x.name).toLocaleUpperCase('pt-BR'))}</b><small>CONTA FINAL ${esc(k.slice(-4))}</small></div></div><div class="bankValue"><b class="${valid&&x.balance<0?'expense':''}">${valid?money(x.balance/100):'Não informado'}</b><small>Posição: ${esc(bankDisplayDate(x.date))}</small></div>${future?'<details class="bankNotice"><summary>⚠ Data futura</summary><small>A data do saldo importado é posterior à data atual. O valor continua incluído no consolidado.</small></details>':days>7?`<div class="bankNotice">Atualizado há ${days} dias</div>`:''}</article>`
  }).join('')||'<p>Nenhuma conta importada.</p>'}</div>${warnings.length?`<details class="bankWarnings"><summary>⚠ Avisos de conciliação (${warnings.length})</summary>${warnings.map(x=>`<p>${esc(bankDisplayDate(x.start))} a ${esc(bankDisplayDate(x.end))} · ${esc(x.warning)}</p>`).join('')}</details>`:''}<label class="bankFilterLabel">Conta<select onchange="bankAccountFilter=this.value;render()"><option value="">Todas</option>${ordered.map(([k,x])=>`<option value="${esc(k)}" ${bankAccountFilter===k?'selected':''}>${esc(x.name)} · ${esc(k.slice(-4))}</option>`).join('')}</select></label>${ofxDraft?`<h3>Revisar extratos</h3>${ofxDraft.map(x=>`<p>${esc(x.institution)} · ${x.start} a ${x.end} · ${x.emptyVerified?"Sem movimentação — validado":x.rows.length+" movimentos"}${x.warning?" · ⚠ "+esc(x.warning):""} · saldo ${(Number.isFinite(x.balance)?money(x.balance/100):"Não informado")}</p>`).join('')}<button class="primary wide" onclick="commitOFX()">Confirmar importação</button><button class="wide" onclick="ofxDraft=null;render()">Cancelar</button>`:''}`
}
async function readOFX(input){
  try{
    let drafts=[];
    for(let f of input.files)drafts.push(parseOFX(await f.text()));
    ofxDraft=drafts;
    render()
  }catch(e){alert(e.message)}
}
async function commitOFX(){
  if(!ofxDraft)return;
  let warnings=ofxDraft.map(x=>x.warning).filter(Boolean);
  if(warnings.length&&!confirm(warnings.join("\n")+"\nConfirmar importação com ressalva?"))return;
  let bank=[...(data.bank||[])],snapshots=[...(data.bankSnapshots||[])],added=0;
  try{
    for(let x of ofxDraft){
      for(let r of x.rows){
        let old=bank.find(y=>y.account===r.account&&y.fitid===r.fitid);
        if(old){
          if(old.c!==r.c||old.b!==r.b||old.date!==r.date)throw Error('FITID com dados divergentes');
          continue
        }
        bank.push(r.pix&&!r.detail?r:learnApply(r,true));
        added++
      }
      let {rows,...snap}=x;
      snapshots=snapshots.filter(y=>!(y.account===x.account&&y.start===x.start&&y.end===x.end));
      snapshots.push(snap)
    }
    if(await importSave({...data,bank:bank.sort((a,b)=>a.date.localeCompare(b.date)),bankSnapshots:snapshots,importLog:[...(data.importLog||[]),{date:new Date().toISOString(),type:'Extratos',mode:'merge',added,files:ofxDraft.map(x=>x.filename||x.institution)}]},false)){
      let end=ofxDraft.map(x=>x.end).sort().at(-1);
      ofxDraft=null;
      $('month').value=end.slice(0,7);
      bankScope='month';
      render();
      alert(added+' novas movimentações. Saldos disponíveis registrados.')
    }
  }catch(e){alert(e.message)}
}
const pdfBanks=['99Pay','Clear','Bradesco','Itaú','Mercado Pago','Nubank','Santander','Outro'];
function pdfBankGuess(name){
  let n=String(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  return /99\s*pay/.test(n)?'99Pay':/clear/.test(n)?'Clear':/bradesco/.test(n)?'Bradesco':/itau/.test(n)?'Itaú':/mercado.?pago/.test(n)?'Mercado Pago':/nubank/.test(n)?'Nubank':/santander/.test(n)?'Santander':''
}
function pdfPasswordUI(){
  return `<section><h2>Senhas de extratos PDF</h2><p>Guardadas somente no cofre criptografado. Nunca no código do aplicativo.</p>${pdfBanks.map((b,i)=>`<div class="toolbar"><span>${b} · ${data.pdfPasswords?.[b]?'Cadastrada':'Não cadastrada'}</span><button onclick="editPDFPassword(${i})">${data.pdfPasswords?.[b]?'Alterar':'Cadastrar'}</button>${data.pdfPasswords?.[b]?`<button onclick="removePDFPassword(${i})">Remover</button>`:''}</div>`).join('')}</section>`
}
async function editPDFPassword(i){
  let b=pdfBanks[i],p=await askPDFPassword('Senha padrão · '+b);
  if(p===null||!p)return;
  let next={...data,pdfPasswords:{...data.pdfPasswords,[b]:p}};
  if(await importSave(next,false))render()
}
async function removePDFPassword(i){
  let b=pdfBanks[i];
  if(!confirm('Remover senha de '+b+'?'))return;
  let passwords={...data.pdfPasswords};
  delete passwords[b];
  if(await importSave({...data,pdfPasswords:passwords},false))render()
}
