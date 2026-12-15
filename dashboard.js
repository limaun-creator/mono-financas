function render(){
  cats=[...new Set([...defaultCats.filter(c=>!(data.hiddenCats||[]).includes(c)),...(data.categories||[]),...data.tx.map(t=>t.cat),...(data.bank||[]).map(t=>t.cat),...(data.bills||[]).flatMap(b=>b.rows.map(r=>r.cat)),...(data.benefits||[]).map(r=>r.cat)])].filter(Boolean);
  $('cats').innerHTML=cats.map(c=>`<option value="${esc(c)}">`).join('');
  document.body.classList.toggle('dark',!!data.dark);
  let m=$('month').value,a=allTx().filter(t=>t.date.startsWith(m)),inc=sum(a.filter(t=>t.type==='income')),out=sum(a.filter(t=>t.type==='expense')),b=data.bud[m]||0,groups={};
  a.filter(t=>t.type==='expense').forEach(t=>groups[catRoot(t.cat)]=(groups[catRoot(t.cat)]||0)+t.amount);
  let benefitA=benefitExpenses(m),chart=homeCatChart(a.concat(benefitA),out+sum(benefitA),a);
  let html='';
  if(tab===0)html=`<div class="greeting"><h2>Olá!</h2><small>Seu dinheiro, do seu jeito.</small></div>${wealthSummary()}<section class="hero"><small>RESULTADO DO MÊS</small><strong>${money(inc-out)}</strong>${a.some(extraordinary)?`<small class="extraLabel">Sem extraordinários: ${money(inc-out-a.filter(extraordinary).reduce((s,t)=>s+financialSigned(t),0))}</small>`:''}<div class="grid"><div><small>↑ Receitas</small><button onclick="financialOpen('income')">${money(inc)} ›</button></div><div><small>↓ Despesas</small><button class="expense" onclick="financialOpen('expense')">${money(out)} ›</button></div></div></section><button class="primary wide" onclick="openEntry()">＋ Novo lançamento</button>${investSummary()}${monoBudgetMood(b,out,inc,a)}<section><div class="toolbar"><h2>Orçamento</h2><button onclick="budget()">Definir</button></div><b>${money(out)} / ${money(b)}</b><div class="bar"><i style="width:${b?Math.min(100,out/b*100):0}%"></i></div><small>${b?Math.round(out/b*100)+'% utilizado':'Defina sua meta mensal'}</small></section>${benefitHome(m,out)}<section><h2>Despesas por categoria</h2>${benefitA.length?'<small>Consumo consolidado · dinheiro, cartão e benefícios</small>':''}${chart}</section><section><h2>Últimos lançamentos</h2>${rows(a.slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5))}</section>`;
  if(tab===1)html=`<button class="primary wide" onclick="openEntry()">＋ Novo lançamento</button><section><h2>Extrato mensal</h2>${extratoTabs()}<div class="extratoTools"><button class="wide" onclick="financialOpen('all',-1,extratoMode)">Filtrar, ordenar e agrupar lançamentos</button><input class="wide" placeholder="Buscar descrição, categoria ou instituição" value="${esc(extratoQuery)}" oninput="extratoSearch(this.value)"><button class="wide" onclick="financialOpen('all',-1,extratoMode);financialState.uncat=true;financialDraw()">Sem categoria</button></div><div id="results">${extratoMonthRows()}</div></section>`;
  if(tab===2)html=`${reaction("accountant","O gato contador chegou.","Vamos conferir os números registrados.")}<section><h2>Budget vs. Actual</h2><div class="line">Orçamento <b>${money(b)}</b></div><div class="line">Realizado <b>${money(out)}</b></div><div class="line">Disponível no orçamento <b>${money(b-out)}</b></div><button onclick="budget()">Editar orçamento</button></section><section><h2>Projeção • 12 meses</h2><small>Baseada somente nos lançamentos já cadastrados, inclusive futuros.</small>${Array.from({length:12},(_,i)=>{
    let k=shift(m+'-01',i).slice(0,7),ts=allTx().filter(t=>t.date.startsWith(k)),v=sum(ts.filter(t=>t.type==='income'))-sum(ts.filter(t=>t.type==='expense'));
    return `<div class="line"><span>${k.slice(5)}/${k.slice(0,4)}</span><b>${money(v)}</b></div>`
  }).join('')}</section><section><h2>Composição das despesas</h2>${benefitA.length?'<small>Consumo consolidado · dinheiro, cartão e benefícios</small>':''}${chart}</section>`;
  if(tab===3)html=`<section class="hero"><small>PATRIMÔNIO LÍQUIDO</small><strong>${money(sum(data.assets))}</strong></section><button class="primary wide" onclick="addAsset()">＋ Bem, investimento ou dívida</button><section><h2>Posição patrimonial</h2>${data.assets.map(t=>`<div class="line"><span>${esc(t.name)}</span><b>${money(t.amount)}</b><button onclick="if(confirm('Excluir item?')){data.assets=data.assets.filter(t=>t.id!=='${t.id}');save()}">×</button></div>`).join('')||'<div class="empty">Cadastre seus ativos e dívidas.</div>'}</section>`;
  if(tab===4)html=`<section><h2>Personalidade</h2><label><span><input type="checkbox" ${!data.catsOff?"checked":""} onchange="data.catsOff=!this.checked;save()"> Exibir gatos</span></label><label><span><input type="checkbox" ${!data.noAutoBio?"checked":""} onchange="data.noAutoBio=!this.checked;save()"> Tentar Face ID automático</span></label><button onclick="checkUpdate()">Verificar atualizações</button></section><section><h2>Seus dados</h2><p>Os dados ficam neste navegador. Faça backups regularmente.</p><form><button type="button" onclick="exportFile(false)">Exportar extrato CSV (Excel)</button><button type="button" onclick="exportFile(true)">Salvar backup criptografado</button><label>Restaurar backup<input type="file" accept=".json" onchange="restoreSecure(event)"></label><button type="button" onclick="downloadRecovery()">Baixar cópia anterior à restauração</button></form></section><section><h2>Segurança</h2><button class="wide" onclick="enableBio()">Configurar Face ID / passkey</button><button class="wide" onclick="disableBio()">Remover passkey</button><button class="wide" onclick="lockVault()">Bloquear agora</button><h2>Sobre o MONO</h2><p>Versão 2.25.0-rc.1 · Sem conexão bancária ou sincronização em nuvem.</p><p>No iPhone, abra a versão hospedada no Safari e selecione Compartilhar → Adicionar à Tela de Início.</p></section>`;
  if(tab===4)html+=pdfPasswordUI();
  if(tab===5)html=cards();
  if(tab===6)html=importHub()+bankUI()+unifiedWallet();
  if(tab===9)html=investStandalone();
  if(tab===10)html=benefitUI();
  if(tab===7)html=masterUI();
  if(tab===8)html=unifiedWallet()+importsUI();
  if(tab===0||tab===2)html+=reconUI(m);
  $('basis').value=data.basis||'cash';
  document.querySelector('.contextBar').classList.toggle('noBasis',[4,7,8,9,10].includes(tab));
  $('view').innerHTML=([3,5,6,10].includes(tab)?subnav([[6,'Contas'],[5,'Cartões'],[3,'Patrimônio'],[10,'Benefícios']]):[4,7,8].includes(tab)?subnav([[7,'Cadastros'],[8,'Importações'],[4,'Ajustes']]):'')+uxView(html,m);
  $('nav').innerHTML=[[0,'home','Início'],[1,'list','Extrato'],[6,'wallet','Carteira'],[9,'invest','Investir'],[2,'chart','Análises'],[7,'settings','Mais']].map(([i,k,n])=>`<button class="${(i===tab||(i===6&&[3,5,10].includes(tab))||(i===7&&[4,8].includes(tab)))?'active':''}" onclick="go(${i})"><span>${ico(k)}</span>${n}</button>`).join('')
}
let preview=null;
let bankPreview=null,bankFiles=[],bankRaw=null;
const bankKinds=['Receita','Despesa','Reembolso','Transferência','Investimento','Pagamento de cartão','Revisar'];
function bankKind(s,c){
  if(/TRANSF SALDO C\/SAL/.test(s))return 'Receita';
  if(/RENTAB/.test(s))return 'Receita';
  if(/GASTOS CARTAO DE CREDITO/.test(s))return 'Pagamento de cartão';
  if(/APLICACAO|RESGATE/.test(s))return 'Investimento';
  if(/DEVOLUCAO PIX/.test(s))return c>0?'Reembolso':'Revisar';
  if(/PIX|FINANC/.test(s))return 'Revisar';
  return c>0?'Revisar':'Despesa'
}
function parseBank(text){
  let lines=text.replace(/^\uFEFF/,'').split(/\r?\n/),split=l=>{
    let a=[],v='',q=false;
    for(let i=0;i<l.length;i++){
      let c=l[i];
      if(c==='"'){if(q&&l[i+1]==='"'){v+='"';i++}else q=!q}else if(c===';'&&!q){a.push(v);v=''}else v+=c
    }
    a.push(v);
    return a.map(s=>s.trim())
  };
  let header=lines.findIndex(l=>/^Data;Histórico;Docto\./i.test(l));
  if(header<0)throw Error('Cabeçalho Bradesco não reconhecido');
  let account=lines[0].split(';')[0],rows=[],counts={};
  for(let l of lines.slice(header+1)){
    let a=split(l);
    if(!/^\d{2}\/\d{2}\/\d{4}$/.test(a[0]))continue;
    let [d,m,y]=a[0].split('/'),date=`${y}-${m}-${d}`,num=s=>{if(!s)return 0;if(!/^-?[\d.]+,\d{2}$/.test(s))throw Error('Valor inválido: '+s);return br(s)},c=num(a[3]),b=num(a[4]),balance=num(a[5]);
    if(c<0||b<0||(!c&&!b)||c&&b)throw Error('Movimentação inválida');
    let base=JSON.stringify([account,date,a[1],a[2],c,b]),occ=(counts[base]||0)+1;
    counts[base]=occ;
    rows.push({key:base+'|'+occ,date,desc:a[1],doc:a[2],c,b,balance,kind:bankKind(a[1],c-b),cat:/SAL P\/CC/.test(a[1])?'Salário':/RENTAB/.test(a[1])?'Investimentos':/LUZ/.test(a[1])?'Moradia':'Outros'})
  }
  if(!rows.length)throw Error('Nenhuma movimentação encontrada');
  return rows
}
function bankAccount(s){
  let m=String(s).match(/(?:Agência|Ag)\s*:\s*(\d+)\s*\|\s*Conta:\s*([\d-]+)/i);
  if(!m)throw Error('Conta Bradesco não identificada');
  return m[1]+'|'+m[2]
}
function bankIdentity(r){
  let a=r.account;
  if(!a){
    try{a=bankAccount(JSON.parse(r.key.slice(0,r.key.lastIndexOf('|')))[0])}catch{throw Error('Conta antiga não identificada')}
  }
  return JSON.stringify([a,r.date,String(r.doc).replace(/^0+(?=\d)/,''),r.c,r.b])
}
function fixBalances(rows){
  for(let i=1;i<rows.length;i++){
    let r=rows[i],expected=rows[i-1].balance+r.c-r.b;
    if(expected===-r.balance&&r.balance>0)r.balance=expected
  }
  return rows
}
function parseBankPages(pages){
  let rows=[],date='',account='';
  for(let items of pages){
    let header=items.map(x=>x.s).join(' ');
    let a=bankAccount(header);
    if(account&&a!==account)throw Error('PDF contém contas diferentes');
    account=a;
    let docs=items.filter(x=>x.x>295&&x.x<350&&/^\d{5,10}$/.test(x.s)&&x.y>170);
    for(let d of docs){
      let near=items.filter(x=>Math.abs(x.y-d.y)<8),dt=near.find(x=>x.x<90&&/^\d{2}\/\d{2}\/\d{4}$/.test(x.s));
      if(dt){let [dd,m,y]=dt.s.split('/');date=`${y}-${m}-${dd}`}
      let desc=near.filter(x=>x.x>=95&&x.x<295).sort((a,b)=>a.y-b.y||a.x-b.x).map(x=>x.s.trim());
      let nums=near.filter(x=>/^-?[\d.]+,\d{2}$/.test(x.s));
      let val=(lo,hi)=>{
        let n=nums.filter(x=>x.x>=lo&&x.x<hi);
        if(n.length>1)throw Error('Coluna PDF ambígua');
        return n.length?br(n[0].s):0
      };
      let c=val(350,445),b=val(445,510),balance=val(510,595);
      if(!date||!desc.length||(!c&&!b)||c&&b)throw Error('Linha PDF não reconhecida');
      let base=desc.shift(),detail=desc.join(' ').replace(/^(DES|REM):\s*/i,'').replace(/\s+\d{2}\/\d{2}$/,'').trim();
      rows.push({account,date,doc:d.s,c,b,balance,baseDesc:base,detail,desc:detail?base+' — '+detail:base,kind:bankKind(base,c-b),cat:/SAL P\/CC/.test(base)?'Salário':/RENTAB/.test(base)?'Investimentos':'Outros',pdf:true})
    }
  }
  if(!rows.length)throw Error('PDF sem movimentações');
  return fixBalances(rows)
}
async function readBankPDF(f){
  let lib=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  let doc=await openProtectedPDF(lib,f),pages=[];
  try{
    for(let i=1;i<=doc.numPages;i++){
      let p=await doc.getPage(i),v=p.getViewport({scale:1});
      pages.push((await p.getTextContent()).items.filter(x=>x.str.trim()).map(x=>({s:x.str.trim(),x:x.transform[4]*595.2756/v.width,y:(v.height-x.transform[5])*841.8898/v.height})))
    }
  }finally{await doc.destroy()}
  return parseBankPages(pages)
}
function mergeBank(old,incoming){
  let result=old.map(r=>({...r})),groups=new Map();
  for(let r of result){let k=bankIdentity(r);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)}
  let seen=new Map(),added=0,enriched=0;
  for(let r of incoming){
    let k=bankIdentity(r),n=seen.get(k)||0;
    seen.set(k,n+1);
    let g=groups.get(k)||[],prior=g[n];
    if(prior){
      if(r.detail){
        if(prior.detail!==r.detail)enriched++;
        Object.assign(prior,{detail:r.detail,baseDesc:r.baseDesc,desc:r.desc,pdf:true})
      }
      prior.balance=r.balance;
      if(!prior.manual)Object.assign(prior,learnApply(prior,true));
    }else{
      let row=learnApply({...r,key:r.key||k+'|'+(n+1)},true);
      result.push(row);
      g.push(row);
      groups.set(k,g);
      added++
    }
  }
  return {rows:result,added,enriched}
}
let bankReport='';
async function readBank(input){
  let files=[...input.files];
  if(!files.length)return;
  try{
    $('bankcat').hidden=false;
    let csv=[],pdf=[];
    for(let f of files){
      if(/\.pdf$/i.test(f.name)){if(pdf.length)throw Error('Selecione apenas um PDF');pdf=await readBankPDF(f)}else{
        if(csv.length)throw Error('Selecione apenas um CSV');
        csv=fixBalances(parseBank(await f.text()))
      }
    }
    if(csv.length&&pdf.length){
      let keys=a=>a.map(bankIdentity).sort().join('\n');
      if(keys(csv)!==keys(pdf))throw Error('CSV e PDF não correspondem integralmente. Importe separadamente após conferir os períodos.')
    }
    let combined=mergeBank(csv,pdf).rows;
    bankRaw=combined;
    bankFiles=files.map(f=>f.name);
    let m=mergeBank(data.bank||[],combined);
    bankPreview=combined.map(r=>{
      let matches=m.rows.filter(x=>bankIdentity(x)===bankIdentity(r));
      let n=combined.slice(0,combined.indexOf(r)).filter(x=>bankIdentity(x)===bankIdentity(r)).length;
      return {...matches[n]}
    });
    bankReport=`${m.added} novos; ${m.enriched} complementados; ${combined.filter(r=>r.detail).length} com detalhe. Confira antes de salvar.`;
    render()
  }catch(e){$('bankstatus').textContent=e.message}finally{if($('bankcat'))$('bankcat').hidden=true}
}
