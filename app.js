const $=id=>document.getElementById(id), modal=$('modal'), form=$('entry');
const key='mono-v1';
let data=null;
let tab=0,editing=null;
const now=new Date(),today=()=>{
  let d=new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
};
$('month').value=today().slice(0,7);
const money=n=>Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),sum=a=>a.reduce((s,t)=>s+t.amount,0),id=()=>Date.now().toString(36)+Math.random().toString(36).slice(2);
async function save(){try{await persist(data);render()}catch(e){alert(e.message)}}
const defaultCats=['Moradia','Alimentação','Transporte','Saúde','Lazer','Educação','Compras','Assinaturas','Impostos','Salário','Investimentos','Outros'];
let cats=[...defaultCats];
function shift(date,n){
  let [y,m,d]=date.split('-').map(Number),a=new Date(y,m-1+n,1);
  return `${a.getFullYear()}-${String(a.getMonth()+1).padStart(2,'0')}-${String(Math.min(d,new Date(a.getFullYear(),a.getMonth()+1,0).getDate())).padStart(2,'0')}`
}
function openEntry(t){
  editing=t?.id||null;
  form.reset();
  $('entryError').textContent='';
  $('formTitle').textContent=t?'Editar lançamento':'Novo lançamento';
  for(let k of ['type','desc','amount','date','cat','pay'])if(t)form.elements[k].value=t[k];
  if(!t)form.elements.date.value=$('month').value===today().slice(0,7)?today():$('month').value+'-01';
  form.elements.parts.disabled=!!t;
  form.elements.rec.disabled=!!t;
  modal.showModal()
}
form.onsubmit=async e=>{
  e.preventDefault();
  const error=$('entryError');
  error.textContent='';
  try{
    let f=Object.fromEntries(new FormData(form)),n=editing?1:(f.rec?12:Number(f.parts));
    if(f.rec&&Number(f.parts)>1)throw Error('Escolha recorrência ou parcelamento, não ambos.');
    let raw=f.amount.trim().replace(/\s/g,'');
    if(raw.includes(','))raw=raw.replace(/\./g,'').replace(',','.');
    let cents=Math.round(Number(raw)*100);
    if(!Number.isSafeInteger(cents)||cents<=0)throw Error('Informe um valor positivo válido.');
    if(!Number.isInteger(n)||n<1||n>60)throw Error('Quantidade de parcelas inválida.');
    let next=data.tx.filter(t=>t.id!==editing);
    for(let i=0;i<n;i++){
      let amount=f.rec?cents:Math.floor(cents/n)+(i<cents%n?1:0);
      next.push({id:editing||id(),type:f.type,desc:f.desc.trim()+(!f.rec&&n>1?` (${i+1}/${n})`:''),amount:amount/100,date:shift(f.date,i),cat:f.cat.trim(),pay:f.pay})
    }
    let updated={...data,tx:next};
    try{await persist(updated);}catch{
      throw Error('O navegador bloqueou o armazenamento. Abra o arquivo baixado diretamente no Chrome ou Edge, fora da prévia do ChatGPT.');
    }
    data=updated;
    $('month').value=f.date.slice(0,7);
    modal.close();
    render();
    let notice=document.createElement('div');
    notice.setAttribute('role','status');
    notice.textContent='✓ Lançamento salvo com sucesso';
    notice.style.cssText='position:fixed;bottom:95px;left:50%;transform:translateX(-50%);background:#222;color:white;padding:14px 20px;border-radius:12px;z-index:10;text-align:center';
    document.body.append(notice);
    setTimeout(()=>notice.remove(),3500);
  }catch(err){error.textContent=err.message||'Não foi possível salvar.';}
};
function removeTx(i){if(confirm('Excluir este lançamento?')){data.tx=data.tx.filter(t=>t.id!==i);save()}}
function monoCard(date,cat,name,meta,value,actions='',extra='',tone=''){
  let [y,m,d]=String(date).split('-'),months=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  return `<article class="monoentry"><div class="monodate">${catIcon(cat)}<strong>${esc(d||'')} ${months[Number(m)-1]||''}</strong><small>${esc(y||'')}</small></div><div class="monobody"><div class="monotop"><b>${esc(name)}</b><strong class="monovalue ${tone}">${esc(value)}</strong></div><div class="entrychips">${String(meta).split(' · ').filter(Boolean).map(x=>`<span class="${x==='Projetado'?'projectedchip':x==='Sem impacto no resultado'?'neutralchip':''}">${esc(x)}</span>`).join('')}</div>${extra}<div class="monoactions">${actions}</div></div></article>`
}
function openSourceDay(d){
  financialOpen('all',-1,tab===1?extratoMode:'result');
  financialState.from=d;
  financialState.to=d;
  financialDraw()
}
function dailyRows(a,complete=false){
  let groups=new Map();
  for(let t of a.slice().sort((a,b)=>b.date.localeCompare(a.date))){if(!groups.has(t.date))groups.set(t.date,[]);groups.get(t.date).push(t)}
  return [...groups].map(([d,g])=>{
    let v=g.reduce((s,t)=>s+financialSigned(t),0);
    return `<div class="dayhead"><b>${esc(d.split('-').reverse().join('/'))}</b><b class="${financialColor(v)}">${money(v)}${complete&&g.some(extratoNeutral)?' <small> · movimentação líquida</small>':''}</b></div>${rows(g)}`
  }).join('')||rows([])
}
function rows(a){
  return a.length?a.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(t=>monoCard(t.date,t.cat,financialName(t),[t.cat,t.pay,t.bank?'Extrato':t.imported?'Fatura':'Manual',t.projected?'Projetado':'',installmentOrigin(t)].filter(Boolean).join(' · ')+extratoNeutralChip(t),money(financialSigned(t)),t.imported?`<button onclick="openSourceDay('${esc(t.date)}')">Classificar</button>`:`<button class="danger" onclick="openEntry(data.tx.find(t=>t.id==='${t.id}'))">Editar</button><button class="danger" onclick="removeTx('${t.id}')">×</button>`)).join(''):'<div class="empty">Nenhum lançamento neste período.</div>'
}
function budget(){
  let v=prompt('Orçamento total do mês (R$)',data.bud[$('month').value]||'');
  if(v===null)return;
  let n=Number(v.replace(',','.'));
  if(!Number.isFinite(n)||n<0)return alert('Valor inválido');
  data.bud[$('month').value]=n;
  save()
}
function addAsset(){
  let name=prompt('Nome do bem, investimento ou dívida');
  if(!name)return;
  let v=prompt('Valor atual em reais (negativo para dívida)');
  if(v===null)return;
  let amount=Number(v.replace(',','.'));
  if(!Number.isFinite(amount))return alert('Valor inválido');
  data.assets.push({id:id(),name,amount});
  save()
}
async function exportFile(backup){
  if(typeof monoDemo!=='undefined'&&monoDemo)return monoDemoBlocked();
  if(typeof monoMasked!=='undefined'&&monoMasked)return alert("Mostre os valores antes de exportar.");
  if(backup){try{await persist(data);downloadVault();}catch(e){alert(e.message)}return;}
  if(!confirm("CSV sem criptografia. Continuar?"))return;
  let content=backup?JSON.stringify(data,null,2):'Data;Tipo;Descrição;Categoria;Pagamento;Valor\n'+allTx().map(t=>[t.date,t.type==='income'?'Receita':'Despesa',t.desc,t.cat,t.pay,t.amount.toFixed(2).replace('.',',')].map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(';')).join('\n');
  let a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([backup?content:'\ufeff'+content],{type:backup?'application/json':'text/csv;charset=utf-8'}));
  a.download=backup?'mono-backup.json':'mono-extrato.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function restoreLegacy(e){
  if(typeof monoDemo!=='undefined'&&monoDemo)return monoDemoBlocked();
  let f=e.target.files[0];
  if(!f)return;
  f.text().then(s=>{
    let d=JSON.parse(s);
    if(!Array.isArray(d.tx)||!Array.isArray(d.assets)||!d.bud||!d.tx.every(t=>typeof t.amount==='number'&&typeof t.date==='string'&&typeof t.desc==='string'&&/^[a-z0-9]+$/.test(t.id)&&['income','expense'].includes(t.type))||!d.assets.every(t=>typeof t.amount==='number'&&/^[a-z0-9]+$/.test(t.id)))throw Error();
    if(confirm('Substituir os dados atuais pelo backup?')){data=d;save()}
  }).catch(()=>alert('Backup inválido'))
}
const iconPaths={invest:'M3 19h18M4 15l5-5 4 3 7-9M15 4h5v5',home:'M3 10l9-7 9 7v11h-6v-7H9v7H3z',list:'M4 6h16M4 12h16M4 18h16',wallet:'M3 5h17v15H3z M15 10h6v5h-6z',chart:'M12 3v9h9M20 15a9 9 0 1 1-11-11',menu:'M4 6h16M4 12h16M4 18h16',lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3'};
function ico(k){
  if(k==='settings')return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3"/></svg>`;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${iconPaths[k]}"/></svg>`
}
const emojiDefaults={'Moradia':'🏡','Alimentação':'🍕','Transporte':'🚗','Saúde':'💊','Lazer':'🍿','Educação':'📚','Compras':'🛒','Assinaturas':'📱','Impostos':'🧾','Salário':'💼','Investimentos':'🌱','Outros':'🐾'};
const monoCatIcons={home:'M3 10l9-7 9 7v10h-6v-7H9v7H3z',food:'M4 3v6a3 3 0 0 0 6 0V3M7 3v18M17 3c-3 3-4 6-4 10h4v8M17 3v10',cart:'M2 3h3l3 13h11l3-10H6M9 20h.01M18 20h.01',car:'M3 16v-5l2-5h14l2 5v5M3 16h18M6 16v3M18 16v3M6 12h2M16 12h2',health:'M12 21 4 13C-2 6 7 1 12 7c5-6 14-1 8 6zM9 12h6M12 9v6',book:'M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3zM12 6v15',bag:'M4 8h16l1 13H3zM8 8V6a4 4 0 0 1 8 0v2',phone:'M7 2h10v20H7zM10 18h4',receipt:'M5 3l2 2 2-2 3 2 3-2 2 2 2-2v18l-2-2-2 2-3-2-3 2-2-2-2 2zM8 9h8M8 13h8',briefcase:'M3 7h18v14H3zM8 7V3h8v4M3 12h18M10 12v2h4v-2',chart:'M3 3v18h18M6 15l5-5 4 3 6-8M17 5h4v4',play:'M4 4h16v16H4zM10 8l6 4-6 4z',bolt:'M13 2 4 14h7l-1 8 10-13h-7z',wifi:'M3 9a14 14 0 0 1 18 0M6 12a9 9 0 0 1 12 0M9 15a4 4 0 0 1 6 0M12 19h.01',gym:'M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12',fuel:'M3 21V3h10v18M3 11h10M13 14h2l2 3h3v-7l-4-4M2 21h12',card:'M3 5h18v14H3zM3 10h18M6 15h4',transfer:'M3 7h17l-4-4M20 7l-4 4M21 17H4l4-4M4 17l4 4',tag:'M3 3h8l10 10-8 8L3 11zM7 7h.01',paw:'M8 15c-5 4 1 8 4 5 3 3 9-1 4-5l-4-4zM5 10h.01M9 5h.01M15 5h.01M19 10h.01'};
const monoCatLabels={home:'Moradia',food:'Alimentação',cart:'Mercado',car:'Transporte',health:'Saúde',book:'Educação',bag:'Compras',phone:'Assinaturas',receipt:'Impostos',briefcase:'Trabalho',chart:'Investimentos',play:'Lazer',bolt:'Energia',wifi:'Internet',gym:'Academia',fuel:'Combustível',card:'Cartões',transfer:'Transferências',tag:'Geral',paw:'Mascote'};
function monoCatKey(c){
  let v=data.catVisual?.[c];
  if(Object.hasOwn(monoCatIcons,v?.icon||''))return v.icon;
  let e=v?.emoji||'',n=normRule(c);
  let em={'🏡':'home','🏠':'home','🍕':'food','🍔':'food','🍟':'food','🍦':'food','🛒':'cart','🚗':'car','💊':'health','🩺':'health','📚':'book','🛍️':'bag','📱':'phone','🧾':'receipt','💼':'briefcase','🌱':'chart','🍿':'play','💡':'bolt','🌐':'wifi','🏋️':'gym','⛽':'fuel','💳':'card'};
  if(em[e])return em[e];
  for(let [r,k] of [[/ALUGUEL|CONDOMINIO|MORADIA/,'home'],[/ENERGIA|ELETRICIDADE/,'bolt'],[/INTERNET|WIFI/,'wifi'],[/MERCADO|SUPERMERCADO/,'cart'],[/ALIMENT|RESTAUR|IFOOD|99FOOD/,'food'],[/COMBUST|POSTO/,'fuel'],[/TRANSPORT|BLABLA|PEDAGIO/,'car'],[/ACADEMIA|WELLHUB/,'gym'],[/SAUDE|FARMAC|CONSULTA/,'health'],[/EDUCAC|INGLES|AULA/,'book'],[/COMPRA|ELETRONIC/,'bag'],[/ASSINATUR|STREAMING/,'phone'],[/IMPOST|TAXA/,'receipt'],[/SALARIO|TRABALHO/,'briefcase'],[/INVEST/,'chart'],[/LAZER|CORINTHIANS/,'play'],[/CARTO/,'card'],[/CONTAS PROPRIAS|TRANSFER/,'transfer']])if(r.test(n))return k;
  return 'tag'
}
function monoCatSvg(k){
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${monoCatIcons[k]||monoCatIcons.tag}"/></svg>`
}
function catIcon(c){
  let v=data.catVisual?.[c],k=monoCatKey(c),tone=['#FCE6D4','#FBE1E3','#EDE4FA','#EEEEEE'].includes(v?.color)?['#FCE6D4','#FBE1E3','#EDE4FA','#EEEEEE'].indexOf(v.color):k==='chart'?2:k==='health'?1:k==='transfer'||k==='tag'?3:0;
  return `<span class="catbadge monoTone${tone}">${monoCatSvg(k)}</span>`
}
function editCatVisual(i){
  let c=cats[i];
  if(!c)return;
  let d=document.createElement('dialog');
  d.className='metadialog';
  d.innerHTML=`<h2>Ícone da categoria</h2><p>${esc(c)}</p><label>Ícone<select id="monoIconChoice">${Object.entries(monoCatLabels).map(([k,n])=>`<option value="${k}" ${k===monoCatKey(c)?'selected':''}>${n}</option>`).join('')}</select></label><label>Cor<select id="monoIconTone">${['Laranja','Vermelho','Lilás','Neutro'].map((n,j)=>`<option value="${j}" ${['#FCE6D4','#FBE1E3','#EDE4FA','#EEEEEE'][j]===data.catVisual?.[c]?.color?'selected':''}>${n}</option>`).join('')}</select></label><div class="grid"><button id="monoIconCancel">Cancelar</button><button class="primary" id="monoIconSave">Salvar</button></div>`;
  document.body.append(d);
  d.onclose=()=>d.remove();
  d.querySelector('#monoIconCancel').onclick=()=>d.close();
  d.querySelector('#monoIconSave').onclick=()=>{
    data.catVisual={...(data.catVisual||{}),[c]:{...data.catVisual?.[c],icon:d.querySelector('#monoIconChoice').value,color:['#FCE6D4','#FBE1E3','#EDE4FA','#EEEEEE'][Number(d.querySelector('#monoIconTone').value)]}};
    d.close();
    save()
  };
  d.showModal()
}
function reaction(kind,title,body){
  if(data.catsOff)return '';
  let mood=({happy:'happy',sad:'alert',budget:'angry',quiet:'neutral',work:'neutral',accountant:'neutral',alert:'alert'})[kind]||'neutral';
  return `<section class="reaction reaction-${mood}"><span class="monoMascot mood-${mood}" aria-hidden="true"></span><div><b>${esc(title)}</b><p>${esc(body)}</p></div></section>`
}
function monoBudgetMood(b,out,inc,a){
  if(b>0&&out>b)return reaction('budget','Humano, precisamos conversar.','O orçamento registrado foi ultrapassado.');
  let tomorrow=new Date();
  tomorrow.setDate(tomorrow.getDate()+1);
  let due=tomorrow.toLocaleDateString('sv-SE');
  if($('month').value===due.slice(0,7)&&reconciliation().bills.some(x=>!x.advance&&x.date===due&&x.left>0))return reaction('alert','Fatura vence amanhã.','Há fatura importada com saldo a conciliar. Confira se o pagamento já foi realizado.');
  if(b>0&&out/b>=.8)return reaction('quiet','De olho no orçamento.','Você já utilizou pelo menos 80% da meta mensal.');
  if(a.length)return reaction(inc>out?'happy':inc<out?'sad':'quiet',inc>out?'Hoje tem sachê!':inc<out?'Miau... precisamos conversar.':'Tudo equilibrado!','Resultado dos lançamentos registrados; o mês pode estar incompleto.');
  return reaction('quiet','Tudo tranquilo por aqui.','Adicione seus lançamentos para começar.')
}
function go(i){tab=i;render();window.scrollTo(0,0)}
function subnav(items){
  return `<div class="subnav">${items.map(([i,n])=>`<button class="${tab===i?'active':''}" onclick="go(${i})">${n}</button>`).join('')}</div>`
}
async function checkUpdate(){
  if(typeof monoDemo!=='undefined'&&monoDemo)return monoDemoBlocked();
  try{
    let r=await navigator.serviceWorker.getRegistration();
    if(!r)throw Error('Atualização indisponível neste navegador.');
    await r.update();
    alert('Verificação concluída. Se houver nova versão, feche e reabra o MONO.')
  }catch(e){alert(e.message)}
}
function importHub(){
  return `<section><h2>Importar documentos</h2><button class="wide" style="text-align:left;padding:16px" onclick="openImport(5)"><b>💳 Importar faturas</b><br><small>Cartões de crédito · PDF e OFX</small></button><button class="wide" style="text-align:left;padding:16px" onclick="openImport(6)"><b>🏦 Importar extratos</b><br><small>Contas bancárias · PDF, CSV e OFX</small></button><p>Selecione vários arquivos de uma vez. Processamento local.</p><button class="wide" onclick="go(8)">Histórico de importações</button></section>`
}
function openImport(t){
  if(typeof monoDemo!=='undefined'&&monoDemo)return monoDemoBlocked();go(t);$(t===5?'cardImportFile':'bankImportFile').click()}
let uxChoice={};
function uxSelect(t,k){uxChoice[t]=k;render();window.scrollTo(0,0)}
function uxSections(html){
  let t=document.createElement('template');
  t.innerHTML=html;
  return [...t.content.children].map(e=>({title:e.querySelector('h2')?.textContent||'',html:e.outerHTML}));
}
function uxView(html,m){
  let parts=uxSections(html),pick=(...names)=>parts.filter(x=>names.some(n=>x.title.startsWith(n))).map(x=>x.html).join(''), groups=[],fixed='';
  if([3,5,6].includes(tab)){
    fixed=`<div class="walletQuick"><button onclick="go(8)">＋ Importar documentos</button></div>`;
    if(tab===5){
      let imp=pick('Cartões · Importação');
      fixed+=imp.replace(/<button class="wide" onclick="\$\('cardImportFile'\).click\(\)">Importar faturas<\/button>/,'').replace(/<h2>Cartões · Importação<\/h2><p>[^<]*<\/p>/,'');
      groups=[['Resumo',reconUI(m)],['Faturas importadas',pick('Faturas importadas')+parts.filter(x=>!x.title).map(x=>x.html).join('')],['Conciliação',pick('Faturas a lançar')]];
      if(preview)return fixed+pick('Revisar importação');
    }
else if(tab===6){
      if(bankPreview||ofxDraft)return html;
      let bank=pick('Contas · Bancos');
      fixed+='<input id="bankImportFile" type="file" hidden multiple onchange="readUnifiedBank(this)"><p id="bankstatus"></p><div id="bankcat" hidden></div>';
      groups=[['Saldos bancários',bank.replace(/<input id="bankImportFile"[^>]*>/,'').replace(/<p id="bankstatus"><\/p>/,'').replace(/id="bankcat"/,'id="bankcatDetail"')],['Classificação',pick('Movimentações bancárias')]];
    }
else groups=[['Bens e dívidas',html],['Calendário anual',unifiedWallet()]];
  }
else if(tab===2){
    groups=[['Orçamento',pick('Budget vs.')],['Projeções',fcUI()],['Categorias',pick('Composição')],['Qualidade dos gastos',insightsUI()],['Conciliação',pick('Faturas a lançar')],['Auditoria financeira',uxChoice[2]==='Auditoria financeira'?auditUI():'']];
    fixed=parts.filter(x=>!x.title).map(x=>x.html).join('');
  }
else if(tab===8){fixed=importHub();groups=parts.map((x,i)=>[x.title||'Informações '+(i+1),x.html]);}else if(tab===7){
    parts.push(...uxSections(bankUI()).filter(x=>x.title.startsWith('Aprendizado')));
    groups=parts.map((x,i)=>[x.title||'Informações '+(i+1),x.html]);
  }else if(tab===4){groups=parts.map((x,i)=>[x.title||'Informações '+(i+1),x.html]);}
else return html;
  if(!groups.length)return html;
  let k=uxChoice[tab];
  if(!groups.some(g=>g[0]===k))k=groups[0][0];
  return fixed+`<section class="uxmenu"><div class="uxgrid">${groups.map(([n])=>`<button class="${n===k?'active':''}" onclick="uxSelect(${tab},${esc(JSON.stringify(n))})">${esc(n)}</button>`).join('')}</div></section>`+(groups.find(g=>g[0]===k)?.[1]||'');
}
var financialState=null,financialRows=[];

function watchUpdate(registration) {
  function announce() {
    if (!navigator.serviceWorker.controller || document.getElementById('updateNote')) return
    const note=document.createElement('button')
    note.id='updateNote'
    note.style.cssText='position:fixed;bottom:12vh;left:5%;width:90%;z-index:10000;padding:14px;background:#214c44;color:white;border-radius:14px'
    note.textContent='Atualização pronta. Feche todas as janelas do MONO e abra novamente. ×'
    note.onclick=()=>note.remove()
    document.body.append(note)
  }
  if (registration.waiting) announce()
  function observe(){
    const worker=registration.installing
    worker?.addEventListener('statechange',()=>{if(worker.state==='installed')announce()})
  }
  observe()
  registration.addEventListener('updatefound',observe)
}
