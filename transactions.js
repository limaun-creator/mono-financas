function allTx(){return allTxRaw().filter(t=>catInfo(t.cat).type!=='neutral')}
let extratoMode='all',extratoQuery='';
function extratoNeutral(t){
  return catInfo(t.cat).type==='neutral'||!!(t.bank&&!['Receita','Despesa','Reembolso'].includes(t.sourceRow?.kind))
}
function extratoNature(t){
  return t.bank?(t.sourceRow?.kind||'Revisar'):extratoNeutral(t)?'Categoria sem resultado':t.type==='income'?'Receita':'Despesa'
}
function extratoSource(mode='all'){
  if(mode==='result')return allTx();
  let out=allTxRaw(),present=new Set(out.filter(t=>t.bank).map(t=>t.sourceRow));
  for(let r of data.bank||[]){
    if(present.has(r))continue;
    let v=(Number(r.c||0)-Number(r.b||0))/100;
    out.push({sourceRow:r,id:'bank',imported:true,bank:true,date:r.date,desc:r.desc,cat:r.cat||'Outros',pay:r.institution||walletInstitution(r)||'Bradesco',type:v<0?'expense':'income',amount:Math.abs(v)});
  }
  return mode==='neutral'?out.filter(extratoNeutral):out;
}
function financialSource(f=financialState){return extratoSource(f?.scope||'result')}
function extratoSetMode(mode){extratoMode=mode;render()}
function extratoSearch(q){extratoQuery=q;let el=$('results');if(el)el.innerHTML=extratoMonthRows()}
function extratoMonthRows(){
  let m=$('month').value,q=normRule(extratoQuery);
  return dailyRows(extratoSource(extratoMode).filter(t=>t.date.startsWith(m)&&(!q||normRule(financialName(t)+' '+t.desc+' '+t.cat+' '+t.pay+' '+extratoNature(t)).includes(q))),true)
}
function extratoTabs(){
  return `<div class="extratoTabs" role="group" aria-label="Visão do extrato">${[['all','Todas'],['result','Resultado'],['neutral','Neutras']].map(([k,n])=>`<button class="${extratoMode===k?'active':''}" aria-pressed="${extratoMode===k}" onclick="extratoSetMode('${k}')">${n}</button>`).join('')}</div><small>${extratoMode==='result'?'Somente lançamentos que compõem o resultado.':extratoMode==='neutral'?'Transferências, pagamentos de fatura, investimentos e outros sem resultado.':'Inclui movimentações neutras e lançamentos de cartão conforme a visão selecionada. Não representa o saldo bancário.'}</small>`
}
function extratoAuditTargets(ts){
  let a=auditSourceRows();
  return [...new Set(ts.map(t=>a.find(x=>t.bank?x.source==='bank'&&x.r===t.sourceRow:t.imported?x.source==='card'&&x.r===t.sourceRow:x.source==='manual'&&x.r.id===t.id)).filter(Boolean))]
}
function extratoNatureEdit(i){
  let ts=i===undefined?financialRows.filter(t=>finSelected.has(metaKey(t))):[financialRows[i]].filter(Boolean);
  if(!ts.length)return;
  let targets=extratoAuditTargets(ts);
  if(!ts.every(extratoNeutral)||targets.length!==new Set(ts.map(metaKey)).size)return alert('Selecione somente movimentações neutras com origem disponível para alterar a natureza.');
  auditEdit(undefined,targets,()=>{finSelected.clear();if($('financialDialog')?.open)financialList()})
}
function extratoAuditJump(i){
  let t=financialRows[i],x=t&&extratoAuditTargets([t])[0];
  if(!x)return;
  $('financialDialog')?.close();
  auditSelection.clear();
  auditFilter={from:x.date,to:x.date,bank:x.bank,nature:x.nature,status:'',direction:'',q:'',sort:'date'};
  uxChoice[2]='Auditoria financeira';
  go(2)
}
function extratoNeutralChip(t){return extratoNeutral(t)?' · Sem impacto no resultado · '+extratoNature(t):''}
function catBudgetLine(c,v){
  let b=Number(catInfo(c).budget)||0;
  return b?`<small>Orçamento ${money(b)} · ${Math.round(v/b*100)}% utilizado</small>`:''
}
function metaKey(t){
  let r=t.sourceRow;
  if(t.bank)return JSON.stringify(['bank',r.key||bankIdentity(r)]);
  if(t.imported)return JSON.stringify(['card',t.sourceBill?.card,t.sourceBill?.date,t.sourceBill?.rows.indexOf(r)]);
  return JSON.stringify(['manual',t.id])
}
function metaRuleKey(t){return JSON.stringify([t.type,t.pay,normRule(financialName(t))])}
function txMeta(t){
  let m=data.txMeta?.[metaKey(t)]||data.metaRules?.[metaRuleKey(t)]||{};
  return {level:t.type==='expense'&&!extratoNeutral(t)?Number(m.level)||0:0,tags:(m.tags||[]).filter(n=>(data.tags||[]).some(x=>x.name===n))}
}
function metaChips(t){
  let m=txMeta(t);
  return `<div class="metachips">${m.level?`<span>${m.level} · ${essNames[m.level-1]}</span>`:''}${m.tags.map(n=>`<span>${esc(n)}</span>`).join('')}</div>`
}
function metaEdit(i){
  let t=financialRows[i];
  if(!t)return;
  let m=txMeta(t),d=document.createElement('dialog');
  d.className='metadialog';
  d.innerHTML=`<h2>Classificar lançamento</h2><p>${esc(financialName(t))}</p>${t.type==='expense'?`<label>Essencialidade<select id="metaLevel"><option value="0">Sem avaliação</option>${essNames.map((n,j)=>`<option value="${j+1}" ${m.level===j+1?'selected':''}>${j+1} · ${n}</option>`).join('')}</select></label>`:''}<h3>Tags</h3>${(data.tags||[]).map((x,j)=>`<label class="metacheck"><input type="checkbox" data-tag="${j}" ${m.tags.includes(x.name)?'checked':''}>${esc(x.emoji||'🏷️')} ${esc(x.name)}</label>`).join('')||'<p>Crie tags em Mais → Tags.</p>'}<label class="metacheck"><input type="checkbox" id="metaBatch">Aplicar aos lançamentos semelhantes exibidos</label><label class="metacheck"><input type="checkbox" id="metaLearn">Aprender para lançamentos semelhantes</label><div class="grid"><button id="metaCancel">Cancelar</button><button class="primary" id="metaSave">Salvar</button></div>`;
  document.body.append(d);
  d.onclose=()=>d.remove();
  d.querySelector('#metaCancel').onclick=()=>d.close();
  d.querySelector('#metaSave').onclick=async()=>{
    let value={level:Number(d.querySelector('#metaLevel')?.value||0),tags:[...d.querySelectorAll('[data-tag]:checked')].map(x=>data.tags[Number(x.dataset.tag)].name)},next={...data,txMeta:{...data.txMeta},metaRules:{...data.metaRules}};
    let key=metaRuleKey(t),targets=d.querySelector('#metaBatch').checked?financialRows.filter(x=>metaRuleKey(x)===key):[t];
    for(let x of targets)next.txMeta[metaKey(x)]=value;
    if(d.querySelector('#metaLearn').checked)next.metaRules[key]=value;
    try{await persist(next);data=next;d.close();render();financialList()}catch(e){alert(e.message)}
  };
  d.showModal()
}
function editCatInfo(i){
  let c=cats[i],m=catInfo(c),d=document.createElement('dialog');
  d.className='metadialog';
  d.innerHTML=`<h2>${esc(c)}</h2><label>Categoria superior<select id="ciParent"><option value="">Nenhuma</option>${cats.filter(x=>x!==c&&catRoot(x)!==c).map(x=>`<option ${m.parent===x?'selected':''}>${esc(x)}</option>`).join('')}</select></label><label>Tipo<select id="ciType">${[['both','Receita e despesa'],['expense','Despesa'],['income','Receita'],['neutral','Sem impacto no resultado']].map(([v,n])=>`<option value="${v}" ${m.type===v?'selected':''}>${n}</option>`).join('')}</select></label><label>Orçamento mensal (R$)<input id="ciBudget" type="number" min="0" step="0.01" value="${Number(m.budget)||0}"></label><div class="grid"><button id="ciCancel">Cancelar</button><button id="ciSave" class="primary">Salvar</button></div>`;
  document.body.append(d);
  d.onclose=()=>d.remove();
  d.querySelector('#ciCancel').onclick=()=>d.close();
  d.querySelector('#ciSave').onclick=()=>{
    let parent=d.querySelector('#ciParent').value, type=d.querySelector('#ciType').value,budget=Number(d.querySelector('#ciBudget').value);
    if(!Number.isFinite(budget)||budget<0)return alert('Orçamento inválido');
    if(type==='neutral'&&!confirm('Excluir esta categoria dos resultados financeiros? Os registros originais permanecem.'))return;
    data.catInfo={...data.catInfo,[c]:{parent,type,budget}};
    d.close();
    save()
  };
  d.showModal()
}
function tagEdit(i){
  let old=(data.tags||[])[i],name=prompt('Nome da tag',old?.name||'');
  if(!name?.trim())return;
  name=name.trim();
  if((data.tags||[]).some((x,j)=>j!==i&&normRule(x.name)===normRule(name)))return alert('Tag já existe');
  let emoji=prompt('Emoji',old?.emoji||'🏷️');
  if(emoji===null)return;
  let color=prompt('Cor hexadecimal',old?.color||'#EDE4FA');
  if(color===null)return;
  if(!/^#[0-9a-f]{6}$/i.test(color))return alert('Cor inválida');
  let a=[...(data.tags||[])];
  if(old){a[i]={name,emoji,color};tagReplace(old.name,name)}else a.push({name,emoji,color});
  data.tags=a;
  save()
}
function tagReplace(old,name){
  for(let store of [data.txMeta||{},data.metaRules||{}])for(let m of Object.values(store))m.tags=[...new Set((m.tags||[]).flatMap(x=>x===old?(name?[name]:[]):[x]))]
}
function tagDelete(i){
  let t=data.tags[i];
  if(!confirm('Excluir tag '+t.name+'? Nenhum lançamento será apagado.'))return;
  tagReplace(t.name,'');
  data.tags.splice(i,1);
  save()
}
function categoryDepth(c){
  let seen=new Set(),n=0;
  while(catInfo(c).parent&&cats.includes(catInfo(c).parent)&&!seen.has(c)){seen.add(c);c=catInfo(c).parent;n++}
  return n
}
function categoryTreeOrder(){
  let order=data.catOrder||[],rank=c=>order.includes(c)?order.indexOf(c):1e6,sorted=[...cats].sort((a,b)=>rank(a)-rank(b)||a.localeCompare(b,'pt-BR')),out=[],seen=new Set();
  function walk(c){
    if(seen.has(c))return;
    seen.add(c);
    out.push(c);
    sorted.filter(x=>catInfo(x).parent===c).forEach(walk)
  }
  sorted.filter(c=>!cats.includes(catInfo(c).parent)).forEach(walk);
  sorted.forEach(walk);
  return out
}
function catDescendant(c,p){
  let seen=new Set();
  while(p&&!seen.has(p)){if(p===c)return true;seen.add(p);p=catInfo(p).parent}
  return false
}
function catRelocate(c,target,mode){
  if(!c||c===target)return;
  let parent=mode==='inside'?target:mode==='root'?'':catInfo(target).parent||'';
  if(catDescendant(c,parent))return alert('Não é possível mover uma categoria para dentro de sua própria subcategoria.');
  let order=categoryTreeOrder().filter(x=>x!==c),pos=mode==='root'?order.length:order.indexOf(target)+(mode==='before'?0:1);
  order.splice(Math.max(0,pos),0,c);
  data.catOrder=order;
  data.catInfo={...data.catInfo,[c]:{...catInfo(c),parent}};
  save()
}
function catMoveMenu(i){
  let c=cats[i],d=document.createElement('dialog');
  d.className='metadialog';
  d.innerHTML='<h2>Mover categoria</h2><p>'+esc(c)+'</p><label>Destino<select id="cmTarget"><option value="">Nível principal</option>'+cats.filter(x=>!catDescendant(c,x)).map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('')+'</select></label><label>Posição<select id="cmMode"><option value="inside">Dentro da categoria</option><option value="before">Antes</option><option value="after">Depois</option></select></label><div class="grid"><button id="cmCancel">Cancelar</button><button id="cmSave">Mover</button></div>';
  document.body.append(d);
  d.onclose=()=>d.remove();
  d.querySelector('#cmCancel').onclick=()=>d.close();
  d.querySelector('#cmSave').onclick=()=>{
    let t=d.querySelector('#cmTarget').value,m=d.querySelector('#cmMode').value;
    d.close();
    catRelocate(c,t,t?m:'root')
  };
  d.showModal()
}
function catDrag(e,i){
  if(e.button!==0)return;
  let el=e.currentTarget,x=e.clientX,y=e.clientY,active=false,target=null,mode='inside';
  el.setPointerCapture(e.pointerId);
  function clear(){
    document.querySelectorAll('.catmove').forEach(r=>r.classList.remove('catbefore','catafter','catinside'))
  }
  function move(v){
    if(Math.hypot(v.clientX-x,v.clientY-y)>8)active=true;
    if(!active)return;
    clear();
    target=document.elementFromPoint(v.clientX,v.clientY)?.closest('.catmove');
    if(!target||Number(target.dataset.ci)===i){target=null;return}
    let b=target.getBoundingClientRect(),f=(v.clientY-b.top)/b.height;
    mode=f<.25?'before':f>.75?'after':'inside';
    target.classList.add('cat'+mode)
  }
  function end(v){
    el.removeEventListener('pointermove',move);
    el.removeEventListener('pointerup',end);
    el.removeEventListener('pointercancel',end);
    clear();
    if(active){
      el.addEventListener('click',z=>{z.stopImmediatePropagation();z.preventDefault()},{once:true,capture:true});
      if(v.type==='pointerup'&&target)catRelocate(cats[i],cats[Number(target.dataset.ci)],mode)
    }
  }
  el.addEventListener('pointermove',move);
  el.addEventListener('pointerup',end);
  el.addEventListener('pointercancel',end)
}
function catRemove(i){
  let c=cats[i];
  if(c==='Outros')return alert('Outros é a categoria de segurança e não pode ser excluída.');
  let used=allTxRaw().some(t=>t.cat===c)||(data.benefits||[]).some(r=>r.cat===c&&r.net);
  if(used)return alert('Esta categoria possui lançamentos. Reclassifique-os antes de excluir, para preservar os resultados.');
  let refs=JSON.stringify([data.suppliers,data.smartRules,data.bankLabels,data.forecastRules,data.forecast]).includes(JSON.stringify(c));
  if(refs)return alert('Categoria vinculada a regras ou projeções. Remova os vínculos antes de excluir.');
  if(!confirm('Excluir '+c+'? Subcategorias serão movidas para o nível superior.'))return;
  let p=catInfo(c).parent||'';
  for(let x of cats.filter(x=>catInfo(x).parent===c))data.catInfo={...data.catInfo,[x]:{...catInfo(x),parent:p}};
  data.categories=(data.categories||[]).filter(x=>x!==c);
  data.hiddenCats=[...new Set([...(data.hiddenCats||[]),c])];
  data.catOrder=(data.catOrder||[]).filter(x=>x!==c);
  save()
}
let catOrganizing=false;
function catToggleMode(){catOrganizing=!catOrganizing;render()}
function masterUI(){
  let old=masterUIOld(),rest=old.slice(old.indexOf('<section><h2>Fornecedores')),a=allTxRaw(),ordered=categoryTreeOrder();
  return `<section class="catpanel ${catOrganizing?'organizing':''}"><div class="cathead"><h2>Categorias</h2><button onclick="catToggleMode()">${catOrganizing?'Concluir':'Organizar'}</button></div><button class="primary wide" onclick="newCat()">＋ Nova categoria</button>${catOrganizing?'<p><small>Arraste pelo ⠿ para ordenar ou solte no centro de outra categoria para criar uma subcategoria. Toque no ⠿ para escolher o destino.</small></p>':''}<div class="cattree">${ordered.map(c=>{
    let i=cats.indexOf(c),m=catInfo(c),depth=categoryDepth(c),sub=depth>0;
    return `<div class="catmove ${sub?'catsub':'catroot'}" data-ci="${i}" style="--depth:${Math.min(depth,3)}">${catOrganizing?`<button class="catgrip" aria-label="Arrastar ou mover categoria" onpointerdown="catDrag(event,${i})" onclick="catMoveMenu(${i})">⠿</button>`:''}<button class="catemoji" onclick="editCatVisual(${i})" aria-label="Alterar ícone">${catIcon(c)}</button><div class="cattext"><span class="catlevel">${sub?'SUBCATEGORIA':'CATEGORIA'}</span><b>${esc(c)}</b><small>${sub?esc(m.parent)+' · ':''}${a.filter(t=>t.cat===c).length} lançamentos${m.type==='neutral'?' · Não-gasto':''}${m.budget?' · '+money(m.budget)+'/mês':''}</small></div><button class="catedit" aria-label="Editar categoria" onclick="editCatInfo(${i})">✎</button>${catOrganizing?`<button class="catdelete" aria-label="Excluir categoria" onclick="catRemove(${i})">×</button>`:''}</div>`
  }).join('')}</div></section><section><h2>Tags</h2><button class="primary wide" onclick="tagEdit(-1)">＋ Nova tag</button>${(data.tags||[]).map((t,i)=>`<div class="line"><span class="tagpill" style="background:${t.color}">${esc(t.emoji)} ${esc(t.name)}</span><button onclick="tagEdit(${i})">Editar</button><button onclick="tagDelete(${i})">Excluir</button></div>`).join('')}</section>${rest}`
}

