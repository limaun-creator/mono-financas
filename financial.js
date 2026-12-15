function financialOpen(type,catIndex=-1,scope='result',catName=null,catExact=false){
  finSelected.clear();
  let m=$('month').value,cs=[...new Set(allTx().filter(t=>t.date.startsWith(m)&&t.type==='expense').map(t=>catRoot(t.cat)))];
  financialState={type,scope,nature:'',cat:catName??(cs[catIndex]||''),catExact,from:m+'-01',to:m+'-31',q:'',min:'',max:'',pay:'',origin:'',sort:'valueDesc',group:false};
  let d=document.getElementById('financialDialog');
  if(!d){d=document.createElement('dialog');d.id='financialDialog';document.body.append(d)}
  financialDraw();
  if(!d.open){d.showModal();d.querySelector("h2").focus({preventScroll:true})}
}
function financialSet(k,v){
  if(k!=='group'&&k!=='sort')finSelected.clear();
  financialState[k]=v;
  if(k==='cat'){financialState.catExact=false;let note=$('homeCatExactNote');if(note)note.hidden=true}
  financialList()
}
function financialDraw(){
  let f=financialState,d=$('financialDialog'),opts=(a,v)=>a.map(x=>`<option value="${esc(x)}" ${x===v?'selected':''}>${esc(x||'Todas')}</option>`).join('');
  d.innerHTML=`<div class="toolbar"><h2 tabindex="-1" autofocus>${f.type==='income'?'Receitas':f.type==='expense'?'Despesas':'Lançamentos'}</h2><button onclick="$('financialDialog').close()">Fechar</button></div><p>${f.scope==='result'?'Composição conforme a visão financeira selecionada.':'Movimentações do extrato, inclusive as excluídas do resultado.'}</p>${f.catExact?'<p id="homeCatExactNote"><small>Filtro inicial: apenas lançamentos diretos da categoria, sem subcategorias. Alterar a categoria remove essa restrição.</small></p>':''}<div class="toolbar"><small>Período</small><button onclick="finSelected.clear();financialState.from='';financialState.to='';financialDraw()">Todo histórico</button></div><div class="grid"><label>De<input type="date" value="${f.from}" onchange="financialSet('from',this.value)"></label><label>Até<input type="date" value="${f.to.endsWith('-31')?new Date(+f.to.slice(0,4),+f.to.slice(5,7),0).toLocaleDateString('sv-SE'):f.to}" onchange="financialSet('to',this.value)"></label></div><input class="wide" placeholder="Fornecedor, pessoa ou descrição" value="${esc(f.q)}" oninput="financialSet('q',this.value)"><div class="grid"><label>Valor mínimo<input type="number" min="0" step="0.01" value="${f.min}" oninput="financialSet('min',this.value)"></label><label>Valor máximo<input type="number" min="0" step="0.01" value="${f.max}" oninput="financialSet('max',this.value)"></label><label>Categoria<select onchange="financialSet('cat',this.value)">${opts(['',...new Set(financialSource(f).flatMap(t=>homeCatPath(t.cat)).filter(Boolean))],f.cat)}</select></label><label>Instituição / pagamento<select onchange="financialSet('pay',this.value)">${opts(['',...new Set(financialSource(f).map(t=>t.pay).filter(Boolean))],f.pay)}</select></label><label>Origem<select onchange="financialSet('origin',this.value)">${opts(['','Extrato','Fatura','Manual'],f.origin)}</select></label>${f.scope!=='result'?`<label>Natureza<select onchange="financialSet('nature',this.value)">${opts(['',...new Set(financialSource(f).map(extratoNature))],f.nature)}</select></label>`:''}<label>Tag<select onchange="financialSet('tag',this.value)">${opts(['',...(data.tags||[]).map(x=>x.name)],f.tag||'')}</select></label><label>Essencialidade<select onchange="financialSet('level',this.value)">${[['','Todas'],['0','Sem avaliação'],...essNames.map((n,i)=>[String(i+1),n])].map(([v,n])=>`<option value="${v}" ${v===(f.level||'')?'selected':''}>${n}</option>`).join('')}</select></label><label>Ordenar<select onchange="financialSet('sort',this.value)">${[['valueDesc','Maior valor'],['valueAsc','Menor valor'],['dateDesc','Mais recentes'],['dateAsc','Mais antigos'],['nameAsc','Fornecedor A–Z'],['nameDesc','Fornecedor Z–A']].map(([v,n])=>`<option value="${v}" ${f.sort===v?'selected':''}>${n}</option>`).join('')}</select></label></div><label class="groupCheck"><input type="checkbox" ${f.group?'checked':''} onchange="financialSet('group',this.checked)"> Agrupar por fornecedor / pessoa</label><label class="groupCheck"><input type="checkbox" ${f.uncat?'checked':''} onchange="financialSet('uncat',this.checked)"> Sem categoria / Outros</label><div id="financialResults"></div>`;
  financialList()
}
function rawFinancialName(t){return t.sourceRow?.detail||t.sourceRow?.desc||t.desc||''}
function financialName(t){
  let raw=rawFinancialName(t),n=normRule(raw).replace(/[^A-Z0-9]/g,'');
  return /ALIEXPRESS/.test(n)?'AliExpress':/ANUIDADEDIFER/.test(n)&&/ITAU/i.test(normRule(t.pay||''))?'Anuidade Itaú':/LITEVIVO/.test(n)?'Vivo':raw
}
function extraordinary(t){return !!data.extraordinary?.[metaKey(t)]}
async function toggleExtra(i){
  let t=financialRows[i];
  if(!t||t.projected)return;
  let next={...data,extraordinary:{...data.extraordinary,[metaKey(t)]:!extraordinary(t)}};
  try{await persist(next);data=next;render();if($('financialDialog')?.open)financialList()}catch(e){alert(e.message)}
}
function entryActions(t,i){
  if(extratoNeutral(t))return `<button onclick="extratoNatureEdit(${i})">Reclassificar natureza</button><button onclick="extratoAuditJump(${i})">Auditoria</button><button onclick="alert(rawFinancialName(financialRows[${i}]))">Original</button>`;
  return `<button onclick="metaEdit(${i})">Classificar</button>${!t.projected?`<button onclick="toggleExtra(${i})">${extraordinary(t)?'Remover extraordinário':'Extraordinário'}</button>`:''}<button onclick="alert(rawFinancialName(financialRows[${i}]))">Original</button>${t.sourceBill?`<button onclick="installmentAudit(${i})">Origem</button>`:''}`
}
function financialSigned(t){return t.type==='expense'?-t.amount:t.amount}
function financialColor(v){return v>0?'finpositive':v<0?'finnegative':''}
function financialList(){
  let openGroups=new Set([...document.querySelectorAll("#financialResults details.fingroup[open]")].map(x=>x.dataset.group));
  let scroll=$('financialDialog').scrollTop;
  let f=financialState,origin=t=>t.bank?'Extrato':t.imported?'Fatura':'Manual';
  financialRows=financialSource(f).filter(t=>(!f.nature||extratoNature(t)===f.nature)&&(f.type==='all'||t.type===f.type)&&(!f.from||t.date>=f.from)&&(!f.to||t.date<=f.to)&&(!f.cat||(f.catExact?t.cat===f.cat:homeCatPath(t.cat).includes(f.cat)))&&(!f.pay||t.pay===f.pay)&&(!f.origin||origin(t)===f.origin)&&(!f.q||normRule(financialName(t)+' '+rawFinancialName(t)+' '+t.desc+' '+extratoNature(t)).includes(normRule(f.q)))&&(!f.uncat||!t.cat||t.cat==='Outros')&&(!f.tag||txMeta(t).tags.includes(f.tag))&&(!f.level||String(txMeta(t).level||0)===f.level)&&(f.min===''||Math.abs(t.amount)>=Number(f.min))&&(f.max===''||Math.abs(t.amount)<=Number(f.max))).sort((a,b)=>f.sort==='valueDesc'?Math.abs(b.amount)-Math.abs(a.amount):f.sort==='valueAsc'?Math.abs(a.amount)-Math.abs(b.amount):f.sort==='dateDesc'?b.date.localeCompare(a.date):f.sort==='dateAsc'?a.date.localeCompare(b.date):financialName(a).localeCompare(financialName(b),'pt-BR')*(f.sort==='nameDesc'?-1:1));
  finSelected=new Set(financialRows.map(metaKey).filter(k=>finSelected.has(k)));
  let options=t=>[...new Set([...cats,t.cat])].filter(Boolean).sort((a,b)=>a.localeCompare(b,'pt-BR')).map(c=>`<option value="${esc(c)}" ${c===t.cat?'selected':''}>${esc(c.toLocaleUpperCase('pt-BR'))}</option>`).join('');
  let line=(t,i)=>`<label class="groupCheck"><input type="checkbox" ${finSelected.has(metaKey(t))?'checked':''} onchange="finSelect([${i}],this.checked)"> Selecionar lançamento</label>`+monoCard(t.date,t.cat,financialName(t).toLocaleUpperCase('pt-BR'),[t.cat,t.pay,origin(t),t.projected?'Projetado':'',installmentOrigin(t)].filter(Boolean).join(' · ')+extratoNeutralChip(t),money(financialSigned(t)),`${entryActions(t,i)}<button onclick="financialEdit(${i})">Editar</button>`,`<label class="fincategory">Categoria<select aria-label="Categoria do lançamento" onchange="financialCategory(${i},this.value)">${options(t)}</select></label>${metaChips(t)}${extraordinary(t)?'<small class="extraLabel">Extraordinário</small>':''}`).replace('class="monovalue ${tone}"',`class="monovalue ${financialColor(financialSigned(t))}"`),groups=new Map();
  financialRows.forEach((t,i)=>{
    let k=normRule(financialName(t));
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push([t,i])
  });
  let total=financialRows.reduce((s,t)=>s+financialSigned(t),0),gt=g=>g.reduce((s,[t])=>s+financialSigned(t),0),gs=[...groups.values()];
  if(f.sort==='valueDesc'||f.sort==='valueAsc')gs.sort((a,b)=>(Math.abs(gt(b))-Math.abs(gt(a)))*(f.sort==='valueDesc'?1:-1));
  $('financialResults').innerHTML=`<div class="monototal"><span>▤</span><div><h3 class="${financialColor(total)}">${money(total)}</h3><small>${financialRows.length} lançamentos · ${f.scope!=='result'?'Movimentação líquida · não é resultado financeiro':f.type==='all'?'Resultado líquido':'Total filtrado'}</small></div></div>`+finBatchBar()+(f.group?gs.map(g=>`<div class="finbatchgroup"><label class="groupCheck"><input type="checkbox" ${g.every(([t])=>finSelected.has(metaKey(t)))?'checked':''} onchange="finSelect([${g.map(([,i])=>i).join(',')}],this.checked)"> Selecionar fornecedor</label><details class="fingroup" data-group="${esc(normRule(financialName(g[0][0])))}" ${openGroups.has(normRule(financialName(g[0][0])))?'open':''}><summary><span>${esc(financialName(g[0][0]).toLocaleUpperCase('pt-BR'))}<small>${g.length} lançamentos</small></span><b class="${financialColor(gt(g))}">${money(gt(g))}</b></summary>${g.map(([t,i])=>line(t,i)).join('')}</details><button class="finGroupCat" onclick="finBatchOpen([${g.map(([,i])=>i).join(',')}])">Alterar categoria · ${g.length} lançamentos</button></div>`).join(''):financialRows.map(line).join(''))+finSelectionDock();
  $('financialDialog').scrollTop=scroll
}
let finSelected=new Set(),finUndo=null,finBusy=false;
function finSelect(indices,checked){
  for(let i of indices){
    let t=financialRows[i];
    if(t){let k=metaKey(t);checked?finSelected.add(k):finSelected.delete(k)}
  }
  financialList()
}
function finSelectionDock(){
  let n=financialRows.filter(t=>finSelected.has(metaKey(t))).length;
  return n?`<div class="finSelectionDock"><small>${n} selecionados</small><button onclick="finSelected.clear();financialList()">Limpar</button><button class="primary" onclick="finBatchOpen()">Alterar categoria</button></div>`:''
}
function finBatchBar(){
  let n=financialRows.filter(t=>finSelected.has(metaKey(t))).length;
  return `<div class="finbatch"><button class="finGroupCat" ${financialRows.length?'':'disabled'} onclick="finBatchOpen(financialRows.map((_,i)=>i))">Alterar categoria de todos (${financialRows.length})</button><label class="groupCheck"><input type="checkbox" ${n&&n===financialRows.length?'checked':''} onchange="finSelect(financialRows.map((_,i)=>i),this.checked)"> Selecionar todos (${financialRows.length})</label><div class="toolbar"><small>${n} selecionados</small><button class="primary" ${n?'':'disabled'} onclick="finBatchOpen()">Classificar seleção</button></div>${financialRows.some(extratoNeutral)?`<button class="wide" ${n&&financialRows.filter(t=>finSelected.has(metaKey(t))).every(extratoNeutral)?'':'disabled'} onclick="extratoNatureEdit()">Reclassificar natureza da seleção</button>`:''}${finUndo?'<button onclick="finBatchUndo()">Desfazer última classificação</button>':''}</div>`
}
function finBatchOpen(indices=null){
  let targets=indices===null?financialRows.filter(t=>finSelected.has(metaKey(t))):indices.map(i=>financialRows[i]).filter(Boolean);
  if(!targets.length)return;
  let d=document.createElement('dialog');
  d.className='metadialog';
  d.innerHTML=`<h2>Alterar categoria em lote</h2><p>${targets.length} lançamentos · ${new Set(targets.map(metaKey)).size} registros de origem. Parcelas futuras vinculadas ao mesmo registro de origem também recebem a classificação. Parcelas faturadas em registros distintos são independentes.</p><label>Categoria<select id="fbCat"><option value="">Manter atual</option>${cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label><label>Essencialidade (somente despesas)<select id="fbLevel"><option value="">Manter atual</option><option value="0">Sem avaliação</option>${essNames.map((n,i)=>`<option value="${i+1}">${i+1} · ${n}</option>`).join('')}</select></label><label>Tags<select id="fbMode"><option value="add">Adicionar</option><option value="remove">Remover</option></select></label>${(data.tags||[]).map((t,i)=>`<label class="metacheck"><input type="checkbox" data-fbtag="${i}">${esc(t.name)}</label>`).join('')}<label class="metacheck"><input type="checkbox" id="fbLearn">Aprender tags e essencialidade para semelhantes</label><div class="grid"><button id="fbCancel">Cancelar</button><button class="primary" id="fbSave">Salvar</button></div>`;
  document.body.append(d);
  d.onclose=()=>d.remove();
  d.querySelector('#fbCancel').onclick=()=>d.close();
  d.querySelector('#fbSave').onclick=async()=>{
    if(finBusy)return;
    let cat=d.querySelector('#fbCat').value,level=d.querySelector('#fbLevel').value,tags=[...d.querySelectorAll('[data-fbtag]:checked')].map(x=>data.tags[+x.dataset.fbtag].name),remove=d.querySelector('#fbMode').value==='remove',learn=d.querySelector('#fbLearn').checked;
    if(!cat&&level===''&&!tags.length)return alert('Escolha uma alteração.');
    if(cat&&targets.some(t=>!['both',t.type,'neutral'].includes(catInfo(cat).type||'both')))return alert('Categoria incompatível com parte da seleção.');
    let before=data,next={...data,txMeta:{...data.txMeta},metaRules:{...data.metaRules}},bank=new Set(),card=new Set(),manual=new Set();
    for(let t of targets){
      let m=txMeta(t);
      if(level!==''&&t.type==='expense'&&!extratoNeutral(t))m.level=+level;
      if(tags.length)m.tags=remove?m.tags.filter(x=>!tags.includes(x)):[...new Set([...m.tags,...tags])];
      if(level!==''||tags.length){next.txMeta[metaKey(t)]=m;if(learn)next.metaRules[metaRuleKey(t)]=m}
      if(cat){
        if(t.bank)bank.add(t.sourceRow);else if(t.imported)card.add(t.sourceRow);else manual.add(t.id)
      }
    }
    if(cat){
      next.bank=(data.bank||[]).map(r=>bank.has(r)?{...r,cat,manual:true,smart:false}:r);
      next.bills=(data.bills||[]).map(b=>({...b,rows:b.rows.map(r=>card.has(r)?{...r,cat,manual:true}:r)}));
      next.tx=data.tx.map(r=>manual.has(r.id)?{...r,cat}:r)
    }
    finBusy=true;
    try{
      await persist(next);
      data=next;
      finUndo={before,after:next,stamp:JSON.stringify(next)};
      finSelected.clear();
      d.close();
      render();
      financialList()
    }catch(e){alert(e.message)}finally{finBusy=false}
  };
  d.showModal()
}
async function finBatchUndo(){
  if(finBusy||!finUndo)return;
  if(data!==finUndo.after||JSON.stringify(data)!==finUndo.stamp)return alert('Houve outras alterações. Não é seguro desfazer.');
  if(!confirm('Desfazer a última classificação em lote?'))return;
  finBusy=true;
  try{await persist(finUndo.before);data=finUndo.before;finUndo=null;render();financialList()}catch(e){alert(e.message)}finally{finBusy=false}
}
async function financialCategory(i,cat){
  let t=financialRows[i];
  if(!t||!cats.includes(cat))return;
  let r=t.sourceRow, next;
  if(t.bank){
    if(!(data.bank||[]).includes(r))return alert('Origem indisponível');
    next={...data,bank:data.bank.map(x=>x===r?{...x,cat,manual:true,smart:false}:x)}
  }else if(t.imported){
    if(!r||!(data.bills||[]).some(b=>b.rows.includes(r)))return alert('Origem indisponível');
    next={...data,bills:data.bills.map(b=>({...b,rows:b.rows.map(x=>x===r?{...x,cat,manual:true}:x)}))}
  }else{next={...data,tx:data.tx.map(x=>x.id===t.id?{...x,cat}:x)}}
  try{await persist(next);data=next;render();financialList()}catch(e){alert(e.message);financialList()}
}
function financialEdit(i){
  let t=financialRows[i];
  if(!t)return;
  if(t.bank){$('financialDialog').close();smartOpen(data.bank.indexOf(t.sourceRow));return}
  if(!t.imported){$('financialDialog').close();openEntry(t);return}
  let selects=$('financialResults').querySelectorAll('select');
  let sel=[...selects].find(x=>x.getAttribute('onchange')===`financialCategory(${i},this.value)`);
  if(sel)sel.focus()
}
const homeCatExpanded=new Set();
function homeCatPath(c){
  let path=[c],seen=new Set(path);
  while(true){
    let p=catInfo(path[0]).parent;
    if(!p||!cats.includes(p))return path;
    if(seen.has(p))return [c];
    seen.add(p);
    path.unshift(p)
  }
}
function homeCatTree(ts){
  let roots=new Map();
  for(let t of ts){
    if(t.type!=='expense')continue;
    let map=roots,node;
    let cents=Math.round(t.amount*100);
    for(let c of homeCatPath(t.cat)){
      if(!map.has(c))map.set(c,{cat:c,total:0,own:0,count:0,ownCount:0,children:new Map()});
      node=map.get(c);
      node.total+=cents;
      node.count++;
      map=node.children
    }
    node.own+=cents;
    node.ownCount++
  }
  return roots
}
function homeCatOpen(i,exact=false){
  let c=cats[i];
  if(c&&!benefitCategoryDetail(i,exact))financialOpen('expense',-1,'result',c,exact)
}
function homeCatToggle(btn){
  let node=btn.closest('.homeCatNode'),children=node.querySelector(':scope > .homeCatChildren'),c=cats[Number(node.dataset.cat)];
  if(!children)return;
  let open=children.hidden;
  children.hidden=!open;
  btn.setAttribute('aria-expanded',String(open));
  node.classList.toggle('is-collapsed',!open);
  if(open)homeCatExpanded.add(c);else homeCatExpanded.delete(c)
}
function homeCatExpandAll(btn,open){
  for(let el of btn.closest('.homeCatTree').querySelectorAll('.homeCatToggle[aria-expanded]'))if((el.getAttribute('aria-expanded')==='true')!==open)homeCatToggle(el)
}
function homeCatChart(ts,out,cashTs=ts){
  let cashRoots=homeCatTree(cashTs),cashValue=c=>{
    let m=cashRoots,n;
    for(let x of homeCatPath(c)){n=m.get(x);if(!n)return 0;m=n.children}
    return n.total/100
  };
  let roots=homeCatTree(ts),ordered=m=>[...m.values()].sort((a,b)=>b.total-a.total||a.cat.localeCompare(b.cat,'pt-BR'));
  if(!roots.size)return '<div class="empty">Sem despesas registradas.</div>';
  function node(n,depth=0){
    let i=cats.indexOf(n.cat),has=n.children.size>0,closed=has&&!homeCatExpanded.has(n.cat),v=n.total/100;
    let title=`${catIcon(n.cat)}<span class="homeCatName"><b>${esc(n.cat)}</b><small>${n.count} lançamento(s)${has?' · '+n.children.size+' subcategoria(s)':''}</small></span>`;
    let head=has?`<button class="homeCatToggle" aria-expanded="${!closed}" onclick="homeCatToggle(this)"><span class="homeCatChevron" aria-hidden="true">›</span>${title}</button>`:`<div class="homeCatLeaf">${title}</div>`;
    return `<div class="homeCatNode ${depth?'homeCatSub':'homeCatRoot'} ${closed&&depth===0?'is-collapsed':''}" data-cat="${i}"><div class="homeCatHead">${head}<button class="homeCatValue" onclick="homeCatOpen(${i})" aria-label="Detalhar ${esc(n.cat)}">${money(v)} <span aria-hidden="true">›</span></button></div>${depth?'':`${catBudgetLine(n.cat,cashValue(n.cat))}<div class="bar"><i style="width:${out>0?Math.max(0,Math.min(100,v/out*100)):0}%"></i></div>`}${has?`<div class="homeCatChildren" ${closed?'hidden':''}>${ordered(n.children).map(x=>node(x,depth+1)).join('')}${n.ownCount?`<div class="homeCatDirect"><span>Sem subcategoria<small>${n.ownCount} lançamento(s)</small></span><button class="homeCatValue" onclick="homeCatOpen(${i},true)">${money(n.own/100)} ›</button></div>`:''}</div>`:''}</div>`
  }
  return `<div class="homeCatTree"><div class="homeCatControls"><button onclick="homeCatExpandAll(this,true)">Expandir todas</button><button onclick="homeCatExpandAll(this,false)">Recolher todas</button></div>${ordered(roots).map(x=>node(x)).join('')}<small>Os totais das categorias incluem suas subcategorias. Toque no valor para detalhar.</small></div>`
}

