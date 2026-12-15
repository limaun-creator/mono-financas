async function commitBank(){
  if(!bankPreview||!bankRaw)return;
  let mode=$('importMode')?.value||'merge',old=data.bank||[],raw=bankRaw,accounts=new Set(raw.map(bankAcct)),ranges=new Map();
  for(let r of raw){
    let a=bankAcct(r),v=ranges.get(a)||[r.date,r.date];
    ranges.set(a,[r.date<v[0]?r.date:v[0],r.date>v[1]?r.date:v[1]])
  }
  let remove=r=>{
    let a=bankAcct(r),v=ranges.get(a);
    return mode==='reset'?accounts.has(a):mode==='period'&&v&&r.date>=v[0]&&r.date<=v[1]
  };
  let removed=old.filter(remove),base=old.filter(r=>!remove(r)),memory=rememberBank(data,removed),incoming=restoreBankLabels(raw,memory);
  let m=mergeBank(base,incoming);
  for(let r of bankPreview){
    let x=m.rows.find(x=>x.key===r.key);
    if(x&&r.manual)Object.assign(x,{cat:r.cat,kind:r.kind,manual:true})
  }
  if(mode!=='merge'&&!confirm(`Substituir ${removed.length} registros por ${raw.length} registros do arquivo? Confira se o período está completo.`))return;
  let next={...data,bank:m.rows.sort((a,b)=>a.date.localeCompare(b.date)),bankLabels:memory,importLog:[...(data.importLog||[]),{date:new Date().toISOString(),type:'Bradesco',mode,files:bankFiles,added:m.added,removed:removed.length}]};
  if(await importSave(next,mode!=='merge')){
    bankPreview=null;
    bankRaw=null;
    $('month').value=raw.map(r=>r.date).sort().at(-1).slice(0,7);
    bankScope="month";
    render();
    alert(`Importação concluída: ${raw.length} registros no arquivo; ${m.added} novos; ${m.enriched} complementados. Total armazenado: ${next.bank.length}.`)
  }
}
function bankTotals(a){
  let c=a.reduce((s,r)=>s+r.c,0),b=a.reduce((s,r)=>s+r.b,0),gaps=a.slice(1).filter((r,i)=>a[i].balance+r.c-r.b!==r.balance).length;
  return {c,b,gaps,opening:a[0]?.balance-a[0]?.c+a[0]?.b,closing:a.at(-1)?.balance}
}
function legacyBankUI(){
  let stored=data.bank||[],p=bankPreview,a=p||stored.filter(r=>r.date.startsWith($('month').value)),t=bankTotals(a);
  return `<section><h2>Contas · Bradesco</h2><button class="wide" onclick="go(8)">Gerenciar importações</button><input id="bankImportFile" type="file" hidden multiple onchange="readUnifiedBank(this)"><p id="bankstatus">${p?esc(bankReport):""}</p><div id="bankcat" hidden>${reaction("work","Deixa que eu faço as contas.","Lendo seu extrato...")}</div></section><section><h2>${p?'Revisar importação':'Movimentações do mês'}</h2><div class="line">Registros <b>${a.length}</b></div><div class="line">Créditos <b>${money(t.c/100)}</b></div><div class="line">Débitos <b>${money(t.b/100)}</b></div>${a.length?`<div class="line">Saldo final informado <b>${money(t.closing/100)}</b></div><p>${t.gaps} divergências de saldo entre linhas (sinal ou ordem a revisar).</p>`:''}${p?`<label>Modo de importação<select id="importMode"><option value="merge">Complementar sem duplicar</option><option value="period">Substituir período do arquivo</option><option value="reset">Reiniciar conta do arquivo</option></select></label><button class="primary wide" onclick="commitBank()">Salvar movimentações</button><button class="wide" onclick="bankPreview=null;render()">Cancelar</button>`:''}<p>PIX e pagamentos de cartão exigem revisão. Pagamentos de cartão não entram no resultado para evitar duplicidade; não são conciliados automaticamente com Itaú.</p>${a.map((r,i)=>`<div class="line"><div><b>${esc(r.desc)}</b><br><small>${r.date}</small><br><select onchange="bankEdit(${i},'kind',this.value)">${bankKinds.map(k=>`<option ${k===r.kind?'selected':''}>${k}</option>`).join('')}</select><select onchange="bankEdit(${i},'cat',this.value)">${cats.map(k=>`<option ${k===r.cat?'selected':''}>${esc(k)}</option>`).join('')}</select><button onclick="learnBank(${i})">Criar regra</button>${p?'':`<button onclick="removeBankRow(${i})">Excluir</button>`}</div><b>${money((r.c-r.b)/100)}</b></div>`).join('')}</section>`
}
function bankEdit(i,k,v){
  let r=bankPreview?bankPreview[i]:(data.bank||[]).filter(r=>r.date.startsWith($('month').value))[i];
  r[k]=v;
  r.manual=true;
  if(!bankPreview)save()
}
function bankTx(){
  return (data.bank||[]).filter(r=>['Receita','Despesa','Reembolso'].includes(r.kind)).map(r=>({sourceRow:r,id:'bank',imported:true,bank:true,date:r.date,desc:r.desc,cat:r.cat,pay:r.institution||'Bradesco',type:r.kind==='Receita'?'income':'expense',amount:r.kind==='Receita'?(r.c-r.b)/100:(r.b-r.c)/100}))
}
const br=s=>Math.round(Number(s.replace(/\./g,'').replace(',','.'))*100);
function compact(s){return s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/\s/g,'').toLowerCase()}
function parseBill(pages){
  let full=compact(pages[0].join('\n')),due=full.match(/vencimento:(\d\d)\/(\d\d)\/(\d{4})/i),total=full.match(/totaldestafatura([\d.]+,\d\d)/i),card=full.match(/\d{4}\.x{4}\.x{4}\.(\d{4})/i);
  if(!due||!total)throw Error('Formato de fatura não reconhecido.');
  let date=`${due[3]}-${due[2]}-${due[1]}`,rows=[];
  for(let lines of pages.slice(1)){
    let active=false;
    for(let i=0;i<lines.length;i++){
      let l=lines[i].normalize("NFKC").replace(/[\u200B-\u200F\uFEFF]/g,"").replace(/\s+/g," ").replace(/\s*\/\s*/g,"/").replace(/\s*,\s*/g,",").replace(/\s*:\s*/g,": ").trim();
      if(/lancamentos:?(comprasesaques|produtoseservicos)/.test(compact(l))){active=true;continue}
      if(/^(lancamentosnocartao|lancamentosprodutoseservicos|comprasparceladas|totaldoslancamentos|limitesdecredito)/.test(compact(l))){active=false;continue}
      if(/pagamentopix|pagamentoefetuado/.test(compact(l)))continue;
      if(!active)continue;
      l=l.replace(/([−–-])\s+(?=\d[\d. ]*,\s*\d\s*\d$)/,"-");
      l=l.replace(/(\s\d{2}\/\d)\s+(\d)(?=\s+-?\d)/g,"$1$2");
      l=l.replace(/\s+(-?\d(?:[\d. ]*\d)?,\s*\d\s*\d)$/,(v,a)=>" "+a.replace(/\s/g,""));
      l=l.replace(/^(\d)\s+(\d)\//,"$1$2/").replace(/^(\d{2}\/\d)\s+(\d)/,"$1$2");
      let m=l.match(/^(\d\d)\/(\d\d)\s+(.+?)\s+(-?[\d.]+,\d\d)$/);
      if(!m)continue;
      let desc=m[3],part=desc.match(/(\d{2})\/(\d{2})$/),n=part?+part[1]:1,count=part?+part[2]:1;
      if(part)desc=desc.slice(0,part.index).trim();
      let y=+due[3]-(+m[2]>+due[2]?1:0),purchase=`${y}-${m[2]}-${m[1]}`,hint=compact(lines[i+1]||''),cat=/posto|uber|unipark|concessionaria|transporte/.test(compact(desc)+' '+hint)?'Transporte':/restaurante|supermercado|pizzaria|99food/.test(compact(desc)+' '+hint)?'Alimentação':/saude|health|rdsaude/.test(compact(desc)+' '+hint)?'Saúde':/vestuario|aliexpress/.test(compact(desc)+' '+hint)?'Compras':/lazer|wellhub/.test(compact(desc)+' '+hint)?'Lazer':/apple.com|vivo/.test(desc.toLowerCase())?'Assinaturas':'Outros';
      rows.push({desc,cat,purchase,n,count,cents:br(m[4])});
    }
  }
  return {date,card:card?.[1]||'Itaú',total:br(total[1]),rows};
}
function itauInstallments(bills,accrual){
  let groups=new Map(),out=[],closed=new Set(bills.map(b=>JSON.stringify([b.card,b.date.slice(0,7)])));
  for(let b of bills){
    if(walletCardBank(b.card)!=='Itaú'&&!b.card.startsWith('NU '))continue;
    for(let r of b.rows){
      if(!(r.count>1))continue;
      let name=normRule(r.desc).replace(/[^A-Z0-9]/g,'');
      if(/^ANUIDADEDIFER(?:ENCI(?:ADA)?)?$/.test(name))name='ANUIDADEDIFERENCIADA';
      let cycle=shift(b.date,1-r.n).slice(0,7);
      let identity=b.card.startsWith('NU ')?(r.fitid?'FITID:'+r.fitid:'CYCLE:'+cycle):name==='ANUIDADEDIFERENCIADA'?'FEE:'+cycle:r.purchase;
      let key=JSON.stringify([b.card,r.physicalCard||'',identity,name,r.count,cycle]);
      let a=groups.get(key)||[];
      a.push({b,r});
      groups.set(key,a)
    }
  }
  for(let a of groups.values()){
    let by=new Map();
    for(let p of a){let k=p.r.n,arr=by.get(k)||[];arr.push(p);by.set(k,arr)}
    let unique=[...by.values()].every(x=>x.length===1)&&Math.max(...a.map(p=>p.r.cents))-Math.min(...a.map(p=>p.r.cents))<=20;
    let chains=unique?[a]:a.map(p=>[p]);
    let latest=a.reduce((d,p)=>p.b.date>d?p.b.date:d,'');
    for(let chain of chains){
      chain.sort((a,b)=>a.b.date.localeCompare(b.b.date));
      let last=chain.at(-1),r=last.r;
      let emit=(p,date,cents,n,projected)=>({sourceRow:p.r,sourceBill:p.b,installment:n,installmentCount:p.r.count,installmentHistory:chain.map(x=>({date:x.b.date,n:x.r.n,cents:x.r.cents,desc:x.r.desc})),installmentAmbiguous:!unique,id:'imported',imported:true,type:'expense',desc:p.r.desc+` (${n}/${p.r.count})`,cat:p.r.cat,pay:cardLabel(p.b.card),date,amount:cents/100,projected});
      if(accrual){
        out.push(emit(last,r.purchase,chain.reduce((s,p)=>s+p.r.cents,0)+(r.count-chain.length)*r.cents,r.n,false));
        continue
      }
      for(let p of chain)out.push(emit(p,p.b.date,p.r.cents,p.r.n,false));
      if(!unique&&last.b.date!==latest)continue;
      for(let n=r.n+1;n<=r.count;n++){
        let d=shift(last.b.date,n-r.n);
        if(!closed.has(JSON.stringify([last.b.card,d.slice(0,7)])))out.push(emit(last,d,r.cents,n,true))
      }
    }
  }
  return out
}
function installmentOrigin(t){
  if(!t.sourceBill)return '';
  let b=t.sourceBill,r=t.sourceRow,n=t.installment??(r?.n||1);
  if(t.projected&&!t.installment&&r){
    let a=t.date.slice(0,7).split('-').map(Number),z=b.date.slice(0,7).split('-').map(Number);
    n=r.n+(a[0]-z[0])*12+a[1]-z[1]
  }
  return (r?.count>1?`Parcela ${n}/${r.count} · `:'')+'Origem: '+b.date.slice(5,7)+'/'+b.date.slice(0,4)+(t.installmentAmbiguous?' · Revisar possível duplicidade':'')
}
function installmentAudit(i){
  let t=financialRows[i];
  if(!t)return;
  let h=t.installmentHistory||[{date:t.sourceBill?.date,n:t.sourceRow?.n,cents:t.sourceRow?.cents,desc:t.sourceRow?.desc}];
  alert('Data original: '+(t.sourceRow?.purchase||'Não informada')+'\n'+installmentOrigin(t)+'\nHistórico faturado:\n'+h.map(p=>p.date+' · '+p.n+' · '+money(p.cents/100)+' · '+p.desc).join('\n')+(t.installmentAmbiguous?'\nPossível duplicidade: mantida para revisão.':''))
}
function allTxRaw(){
  let out=data.tx.concat(bankTx()),seen=new Map(),accrual=data.basis==='accrual',bills=(data.bills||[]).slice().sort((a,b)=>a.date.localeCompare(b.date)),mpGroups=new Map(),closed=new Set(bills.map(b=>JSON.stringify([b.card,b.date.slice(0,7)])));
  let mpActual=new Map();
  for(let bill of bills){
    let occurrences={};
    for(let r of bill.rows){
      if((walletCardBank(bill.card)==='Itaú'||bill.card.startsWith('NU '))&&r.count>1)continue;
      if((bill.card.startsWith("MP ")||bill.card.startsWith("BR "))&&r.count>1){
        let g=JSON.stringify([bill.card,r.physicalCard||bill.card.slice(3),r.purchase,normRule(r.desc),r.count]);
        let groups=mpActual.get(g)||[];
        let group=groups.find(x=>Math.abs(x.cents-r.cents)<=20&&!x.parts.has(r.n));
        if(!group){
          group=groups.find(x=>Math.abs(x.cents-r.cents)<=20&&x.parts.has(r.n)&&x.parts.get(r.n).date!==bill.date);
        }
        if(!group){group={cents:r.cents,parts:new Map(),bill};groups.push(group);}
        group.parts.set(r.n,{r,date:bill.date,bill});
        mpActual.set(g,groups);
        continue;
      }
      let base=JSON.stringify([bill.card,r.purchase,normRule(r.desc),r.count,r.cents,r.n===1&&r.count===1?bill.date:'']),occ=(occurrences[base]||0)+1;
      occurrences[base]=occ;
      let k=base+'|'+occ;
      if(bill.card.startsWith('MP ')&&r.count>1){
        let g=JSON.stringify([bill.card,r.purchase,normRule(r.desc),r.count]),arr=mpGroups.get(g)||[],used=occurrences[g]||[];
        let idx=arr.findIndex((v,i)=>Math.abs(v-r.cents)<=1&&!used.includes(i));
        if(idx<0){idx=arr.length;arr.push(r.cents)}
        used.push(idx);
        occurrences[g]=used;
        mpGroups.set(g,arr);
        k=g+'|'+idx;
      }
      let emit=(date,cents,part,projected=false)=>({sourceRow:r,sourceBill:bill,id:'imported',imported:true,type:'expense',desc:r.desc+(r.count>1?` (${part}/${r.count})`:''),cat:r.cat,pay:cardLabel(bill.card),date,amount:cents/100,projected});
      if(accrual){if(!seen.has(k))seen.set(k,emit(r.purchase,r.cents*r.count,r.n));}else{
        for(let j=r.n;j<=r.count;j++){
          let d=shift(bill.date,j-r.n),projected=j!==r.n;
          if(projected&&closed.has(JSON.stringify([bill.card,d.slice(0,7)])))continue;
          seen.set(k+'|'+j+'|'+d.slice(0,7),emit(d,r.cents,j,projected));
        }
      }
    }
  }
  for(let groups of mpActual.values())for(let g of groups){
    let parts=[...g.parts.entries()].sort((a,b)=>a[0]-b[0]),last=parts[parts.length-1],r=last[1].r;
    let emit=(date,cents,n,projected,p=last[1])=>({sourceRow:p.r,sourceBill:p.bill||g.bill,installment:n,installmentCount:r.count,id:"imported",imported:true,type:"expense",desc:p.r.desc+` (${n}/${p.r.count})`,cat:p.r.cat,pay:cardLabel(g.bill.card),date,amount:cents/100,projected});
    if(accrual){
      out.push(emit(r.purchase,parts.reduce((s,p)=>s+p[1].r.cents,0)+(r.count-parts.length)*r.cents,r.n,false));
    }else{
      for(let [n,p] of parts)out.push(emit(p.date,p.r.cents,n,false,p));
      for(let n=last[0]+1;n<=r.count;n++){
        let d=shift(last[1].date,n-last[0]);
        if(!closed.has(JSON.stringify([g.bill.card,d.slice(0,7)])))out.push(emit(d,r.cents,n,true));
      }
    }
  }
  return out.concat([...seen.values()],itauInstallments(bills,accrual));
}
let reconShowAll=false;
function reconciliation(){
  let payments=(data.bank||[]).filter(r=>r.kind==='Pagamento de cartão'&&r.b>r.c).map(r=>({key:r.key,date:r.date,desc:r.desc,total:r.b-r.c,left:r.b-r.c})),bills=(data.bills||[]).map(b=>({key:JSON.stringify([b.card,b.date]),date:b.date,card:b.card,total:Math.max(0,b.total),left:Math.max(0,b.total)})),links=[];
  for(let b of data.bills||[]){
    let n=(b.card.startsWith('MP ')||b.card.startsWith('NU '))?Math.max(0,-(b.financialAdjustment||0)):0;
    if(n)bills.push({key:JSON.stringify([b.card,b.date,'advance']),date:b.date,card:b.card,total:n,left:n,advance:true,details:b.advancePayments||b.paymentDetails||[]});
  }
  let apply=(p,b,n,manual)=>{
    if(!p||!b||!Number.isSafeInteger(n)||n<=0||n>p.left||n>b.left)return false;
    p.left-=n;
    b.left-=n;
    links.push({p:p.key,b:b.key,n,manual});
    return true
  };
  for(let l of data.cardLinks||[])apply(payments.find(p=>p.key===l.p),bills.find(b=>b.key===l.b),l.n,true);
  return {payments,bills,links};
}
function reconUI(month){
  let r=reconciliation(),ps=r.payments.filter(p=>!month||p.date.startsWith(month)).slice().sort((a,b)=>b.date.localeCompare(a.date)||reconPaymentName(a.desc).localeCompare(reconPaymentName(b.desc),'pt-BR')),bills=r.bills.slice().sort(reconBillSort),links=r.links.slice().sort((a,b)=>{
    let pa=r.payments.find(p=>p.key===a.p),pb=r.payments.find(p=>p.key===b.p);
    return (pb?.date||'').localeCompare(pa?.date||'')
  }),pending=ps.reduce((s,p)=>s+p.left,0),total=ps.reduce((s,p)=>s+p.total,0);
  return `<section><h2>Faturas a lançar${month?' · mês':''}</h2><div class="line">Pagamentos identificados <b>${money(total/100)}</b></div><div class="line">Conciliados <b>${money((total-pending)/100)}</b></div><div class="line">Saldo a conciliar <b>${money(pending/100)}</b></div>${pending?'<p>Relatório possivelmente incompleto: há pagamentos sem fatura conciliada.</p>':''}${month?'<button onclick="go(5)">Conferir conciliação</button>':`<p>Confirme o cartão e o vencimento antes de vincular. Pagamentos parciais são permitidos.</p><button onclick="reconShowAll=!reconShowAll;render()">${reconShowAll?'Ocultar conciliados':'Mostrar conciliados'}</button>${ps.map((p,i)=>!reconShowAll&&!p.left?'':`<div class="line"><div><b>${esc(reconPaymentName(p.desc))}</b><br><small>${dateBr(p.date)} · Pendente ${money(p.left/100)}</small></div>${p.left?`<button onclick="reconPick(${r.payments.indexOf(p)})">Conciliar</button>`:''}</div>`).join('')||'Nenhum pagamento identificado.'}<h3>Faturas importadas a conciliar</h3>${bills.map(b=>`<div class="line"><div><b>${esc(billDisplayLabel(b))}</b><br><small>${esc(billDisplayMeta(b))}</small></div><b>${money(b.left/100)}</b></div>`).join('')}<h3>Vínculos</h3>${links.map((l,i)=>{
    let p=r.payments.find(x=>x.key===l.p),b=r.bills.find(x=>x.key===l.b);
    return `<div class="line"><span><b>${esc(reconPaymentName(p?.desc||''))}</b><br><small>${dateBr(p?.date||'')} → ${billDisplayLabel(b)}${b?.advance?' · Antecipação':''}</small><br>${money(l.n/100)}</span><button onclick="reconUndo(${r.links.indexOf(l)})">Desfazer</button></div>`
  }).join('')}`}</section>`;
}
function reconPick(i){
  let r=reconciliation(),p=r.payments[i];
  if(!p||!p.left)return;
  let bs=r.bills.filter(b=>b.left).sort((a,b)=>Number(b.advance&&/MERCADO PAGO/i.test(p.desc)&&b.left===p.left&&Math.abs(Date.parse(b.date)-Date.parse(p.date))<=62*86400000)-Number(a.advance&&/MERCADO PAGO/i.test(p.desc)&&a.left===p.left&&Math.abs(Date.parse(a.date)-Date.parse(p.date))<=62*86400000)||Math.abs(a.left-p.left)-Math.abs(b.left-p.left)||Math.abs(Date.parse(a.date)-Date.parse(p.date))-Math.abs(Date.parse(b.date)-Date.parse(p.date)));
  if(!bs.length)return alert('Importe a fatura correspondente primeiro.');
  let choice=prompt('Escolha a fatura (confirme cartão e data):\n'+bs.map((b,i)=>`${i+1}. ${billDisplayLabel(b)} · ${billDisplayMeta(b)} · ${money(b.left/100)}`).join('\n'),'1');
  if(choice===null)return;
  let b=bs[Number(choice)-1];
  if(!b)return alert('Fatura inválida.');
  let max=Math.min(p.left,b.left),v=prompt('Valor a conciliar (R$)',(max/100).toFixed(2).replace('.',','));
  if(v===null)return;
  let n=br(v);
  if(!Number.isSafeInteger(n)||n<=0||n>max)return alert('Valor inválido.');
  if(confirm('Confirmar vínculo de '+money(n/100)+'?'))reconSave([...(data.cardLinks||[]),{p:p.key,b:b.key,n}]);
}
async function reconSave(links){
  let next={...data,cardLinks:links};
  try{await persist(next);data=next;render()}catch(e){alert('Não foi possível salvar: '+e.message)}
}
function reconUndo(i){
  let l=reconciliation().links[i];
  if(!l||!confirm('Desfazer vínculo?'))return;
  let a=(data.cardLinks||[]).slice(),j=a.findIndex(x=>x.p===l.p&&x.b===l.b&&x.n===l.n);
  if(j>=0){a.splice(j,1);reconSave(a)}
}
function repairMPItems(items){
  let bad=new Set(items.filter(x=>/zovimentaçZes|Valor em \$4|íonsumos de|\$4\s+[\d%M+]/.test(x.str)).map(x=>x.fontName));
  if(!bad.size)return;
  let map={"ó": "A", "z": "M", "N": "Z", "O": "O", "K": "N", "*": "K", "T": "T", "P": "P", "L": "L", "í": "C", "U": "*", "E": "E", "S": "S", "$": "R", "õ": "D", "F": "I", "V": "V", "M": "4", "y": "U", "G": "G", "8": "J", "9": "8", " ": " ", "l": "l", "i": "i", "p": "p", "a": "a", "B": "y", "H": "B", "r": "r", "s": "s", "d": "d", "e": "e", "b": "z", "m": "m", "ê": "b", "o": "o", "v": "v", "n": "n", "t": "t", "ç": "ç", "Z": "õ", "1": "1", "3": "5", "/": "/", "2": "2", "%": "9", ",": ",", "0": "0", ")": "7", "J": ".", "+": "3", "6": "6", "4": "$", "u": "u", "à": "k", "k": "H", "5": "F"};
  for(let x of items)if(bad.has(x.fontName))x.str=Array.from(x.str,c=>map[c]??c).join('');
}
function parseBradesco(pages){
  let first=pages[0].join(' ').replace(/Total da fatura\s+(R\$\s*[\d.]+,\d{2})\s+Vencimento\s+/i,'Total da fatura Vencimento $1 '),due=first.match(/Total da fatura\s+Vencimento\s+R\$\s*([\d.]+,\d{2})\s+(\d{2})\/(\d{2})\/(\d{4})/i);
  if(!due)throw Error('Total ou vencimento Bradesco não reconhecido');
  let date=`${due[4]}-${due[3]}-${due[2]}`,total=br(due[1]),main='',physical='',rows=[],paymentDetails=[],active=false,previous=first.match(/Saldo anterior\s*\.*\s*R\$\s*([\d.]+,\d{2})/i),credits=first.match(/Créditos\/Pagamentos\s*\.*\s*R\$\s*([\d.]+,\d{2})/i),future=null;
  for(let lines of pages.slice(1)){
    for(let l of lines){
      let f=l.match(/Total para as próximas faturas\s+R\$\s*([\d.]+,\d{2})/i);
      if(f)future=br(f[1]);
      let c=l.match(/Número do Cartão\s+\d{4}\s+X{4}\s+X{4}\s+(\d{4})/i);
      if(c){main=main||c[1];physical=c[1];}
      let a=l.match(/Cartão\s+\d{4}\s+X{4}\s+X{4}\s+(\d{4})/i);
      if(a)physical=a[1];
      if(/^Lançamentos\b/i.test(l)){active=true;continue}
      if(/^Total da fatura em real/i.test(l)){active=false;continue}
      if(!active)continue;
      let m=l.match(/^(\d{2})\/(\d{2})\s+(.+?)\s*\|\s*([\d.]+,\d{2})\s*(-?)$/);
      if(!m)continue;
      let desc=m[3].trim(),cents=br(m[4])*(m[5]?-1:1);
      if(/PAGTO\.?|PAGAMENTO.*FATURA/i.test(desc)){
        paymentDetails.push({date:`${+due[4]-(+m[2]>+due[3]?1:0)}-${m[2]}-${m[1]}`,amount:Math.abs(cents),desc});
        continue
      }
      let part=desc.match(/(\d{2})\/(\d{2})$/),n=part?+part[1]:1,count=part?+part[2]:1;
      if(part)desc=desc.slice(0,part.index).trim();
      if(n<1||count<n)throw Error('Parcela Bradesco inválida');
      let cutoff=new Date(Date.UTC(+due[4],+due[3]-n,1)),y=cutoff.getUTCFullYear()-(+m[2]>cutoff.getUTCMonth()+1?1:0);
      let cat=/99food|ifd\*|tauste|confianca/i.test(desc)?'Alimentação':/99\*|uber|posto/i.test(desc)?'Transporte':/vivo|livelo/i.test(desc)?'Assinaturas':/riachuelo|nike|alipay|shopping/i.test(desc)?'Compras':'Outros';
      rows.push({desc,cat,purchase:`${y}-${m[2]}-${m[1]}`,n,count,cents,physicalCard:physical});
    }
  }
  if(!main||!rows.length)throw Error('Lançamentos Bradesco não reconhecidos');
  let financialAdjustment=previous&&credits?br(previous[1])-br(credits[1]):0;
  return {date,card:'BR '+main,total,rows,financialAdjustment,paymentDetails,future};
}
function brLines(items,w){
  let groups=[];
  for(let x of items){
    let y=x.transform[5],g=groups.find(g=>Math.abs(g.y-y)<3);
    if(!g){g={y,items:[]};groups.push(g)}
    g.items.push(x)
  }
  return groups.sort((a,b)=>b.y-a.y).flatMap(g=>{
    let a=g.items.sort((a,b)=>a.transform[4]-b.transform[4]),left=a.filter(x=>x.transform[4]<w*.60),right=a.filter(x=>x.transform[4]>=w*.60),join=z=>z.map(x=>x.str.trim()).join(' '),l=join(left),r=join(right);
    if(/^\d{2}\/\d{2}\b/.test(l)){
      let desc=join(left.filter(x=>x.transform[4]<w*.335)),amount=join(left.filter(x=>x.transform[4]>=w*.51));
      return [desc+' | '+amount,r]
    }
    return [l,r]
  });
}
function addItauFees(b,pages){
  if(!b.rows.length)return b;
  let missing=b.total-b.rows.reduce((s,r)=>s+r.cents,0);
  if(missing<=0)return b;
  let lines=pages.slice(1).flat().map(l=>l.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim());
  let types=[[/juros.*(?:financiamento|rotativo)/,'Juros de financiamento'],[/juros.*mora/,'Juros de mora'],[/multa/,'Multa por atraso'],[/iof/,'IOF']];
  let amount=l=>{
    let m=l.match(/(?:^|\s|\$)(\d[\d.]*,\s*\d\s*\d)\s*$/);
    return m?br(m[1].replace(/\s/g,'')):null
  };
  for(let i=0;i<lines.length;i++){
    if(!/total.*encargos|encargos.*total/.test(lines[i]))continue;
    let total=amount(lines[i]);
    if(total!==missing)continue;
    let block=lines.slice(Math.max(0,i-9),i),fees=[];
    for(let [pattern,desc] of types){
      let hits=block.filter(l=>pattern.test(l)&&amount(l)!==null);
      if(hits.length!==1)break;
      fees.push({desc,cat:desc==='IOF'?'Impostos':'Outros',purchase:b.date,n:1,count:1,cents:amount(hits[0])});
    }
    if(fees.length!==4||fees.reduce((s,r)=>s+r.cents,0)!==total)continue;
    if(fees.some(f=>f.cents&&b.rows.some(r=>r.cents===f.cents&&types.some(([p,d])=>d===f.desc&&p.test(compact(r.desc))))))continue;
    return {...b,rows:[...b.rows,...fees.filter(r=>r.cents>0)]};
  }
  for(let i=4;i<lines.length;i++){
    let total=amount(lines[i]);
    if(total!==missing)continue;
    let block=lines.slice(i-4,i);
    let rates=[/\d+\s*,\s*\d+\s*%/,/1\s*,\s*00\s*%/,/2\s*,\s*00\s*%/,/0\s*,\s*38\s*%.*0\s*,\s*00820\s*%/];
    if(!block.every((l,j)=>rates[j].test(l)&&amount(l)!==null))continue;
    if(!/encarg|total/.test(lines[i])&&!lines.slice(Math.max(0,i-8),i-4).some(l=>/encarg/.test(l)))continue;
    let fees=block.map((l,j)=>({desc:types[j][1],cat:j===3?'Impostos':'Outros',purchase:b.date,n:1,count:1,cents:amount(l)}));
    if(fees.reduce((s,r)=>s+r.cents,0)!==total)continue;
    if(fees.some(f=>f.cents&&b.rows.some(r=>r.cents===f.cents&&types.some(([p,d])=>d===f.desc&&p.test(compact(r.desc))))))continue;
    return {...b,rows:[...b.rows,...fees.filter(r=>r.cents>0)]};
  }
  return b;
}
async function readOneBill(f){
  if(!f)return;
  if(!/\.(pdf|ofx)$/i.test(f.name))throw Error("Selecione uma fatura PDF ou OFX");
  if(/\.ofx$/i.test(f.name))return parseNuCard(await f.text(),f.name);
  let text=await unifiedPDF(f);
  if(/SANTANDER/i.test(text)&&/Detalhamento da Fatura/i.test(text))return parseSTCard(text);
  try{
    $('pdfstatus').textContent='Lendo PDF…';
    $('pdfcat').hidden=false;
    let pdfjs=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
    let doc=await openProtectedPDF(pdfjs,f),pages=[],mp=false,brad=false;
    for(let i=1;i<=doc.numPages;i++){
      let page=await doc.getPage(i),items=(await page.getTextContent()).items.filter(x=>x.str.trim()),w=page.getViewport({scale:1}).width;
      repairMPItems(items);
      if(i===1)brad=/bradesco/i.test(items.map(x=>x.str).join(" "))&&/Fatura Mensal/i.test(items.map(x=>x.str).join(" "));
      if(i===1)mp=/mercado\s*pago/i.test(items.map(x=>x.str).join(" "));
      if(brad&&i===1){
        let header=items.filter(x=>x.transform[4]>w*.65).map(x=>x.str.trim()).join(" ");
        header=header.replace(/Total da fatura\s+(R\$\s*[\d.]+,\d{2})\s+Vencimento\s+/i,"Total da fatura Vencimento $1 ");
        let h=header.match(/Total da fatura\s+Vencimento\s+R\$\s*([\d.]+,\d{2})\s+(\d{2}\/\d{2}\/\d{4})/i);
        if(h)pages.push([h[0],...items.map(x=>x.str.trim())]);else pages.push(items.map(x=>x.str.trim()));
        continue
      }
      if(brad&&i>1){pages.push(brLines(items,w));continue}
      let columns=i===1||mp?[items]:[items.filter(x=>x.transform[4]<w*.58),items.filter(x=>x.transform[4]>=w*.58)];
      let lines=[];
      for(let col of columns){
        let groups=[];
        for(let x of col){
          let y=x.transform[5],g=groups.find(g=>Math.abs(g.y-y)<4.5);
          if(!g){g={y,items:[]};groups.push(g)}
          g.items.push(x)
        }
        lines.push(...groups.sort((a,b)=>b.y-a.y).map(g=>g.items.sort((a,b)=>a.transform[4]-b.transform[4]).map(x=>x.str.trim()).join(' ')));
      }
      pages.push(lines);
    }
    window.monoDiagnostic=pages.slice(1).map(ls=>ls.map(l=>l.replace(/[A-Za-zÀ-ÿ]+/g,"X")).join("\n")).join("\n---\n");
    preview=brad?parseBradesco(pages):mp?parseMP(pages):parseBill(pages);
    if(!brad&&!mp&&preview.rows.reduce((s,r)=>s+r.cents,0)!==preview.total){
      let alt=pages.map((ls,i)=>i===0?ls:ls.map(l=>l.replace(/^[^0-9]*?(?=\d{2}\s*\/\s*\d{2}\s)/,"")));
      let candidate=parseBill(alt.map((ls,i)=>i===0?ls:["Lançamentos: compras e saques",...ls.slice(0,ls.findIndex(l=>/Compras parceladas/i.test(l))<0?ls.length:ls.findIndex(l=>/Compras parceladas/i.test(l))).filter(l=>! /^(Limites de crédito|Lançamentos no cartão|Lançamentos produtos e serviços|Total dos lançamentos)/i.test(l))]));
      if(candidate.rows.reduce((s,r)=>s+r.cents,0)===candidate.total)preview=candidate;
    }
    if(!brad&&!mp)preview=addItauFees(preview,pages);
    preview.rows=preview.rows.map(r=>learnApply(r,false));
    return preview;
  }catch(e){
    $('pdfstatus').textContent=e.message+' — confira a conexão e o formato do PDF.';
    let d=document.createElement('details');
    let h=document.createElement('summary');
    h.textContent='Diagnóstico de leitura';
    d.append(h);
    let t=document.createElement('textarea');
    t.readOnly=true;
    t.style.width='100%';
    t.value=window.monoDiagnostic||'Sem texto extraído';
    d.append(t);
    $('pdfstatus').after(d);
    throw e;
  }finally{if($('pdfcat'))$('pdfcat').hidden=true}
}
function cards(){
  let bills=data.bills||[],p=preview,html=`<section><h2>Cartões · Importação</h2><p>Selecione faturas fechadas em PDF (Itaú, Mercado Pago, Bradesco, Santander) ou OFX (Nubank). O arquivo é processado no dispositivo; a biblioteca de leitura é carregada pela internet.</p><button class="wide" onclick="$('cardImportFile').click()">Importar faturas</button><input id="cardImportFile" type="file" hidden multiple onchange="readBill(this)"><p id="pdfstatus" role="status"></p><div id="pdfcat" hidden>${reaction("work","Deixa que eu faço as contas.","Lendo sua fatura...")}</div></section>`;
  if(p){
    let total=billExtracted(p),ok=billAllowed(p);
    html+=`<section><h2>Revisar importação</h2>${batchUI()}<p>${esc(cardLabel(p.card))} · Vencimento: ${esc(p.date)} · ${p.rows.length} lançamentos</p><div class="line">Fatura <b>${money(p.total/100)}</b></div>${p.financialAdjustment?`<div class="line">Ajuste financeiro (saldo anterior menos pagamentos) <b>${money(p.financialAdjustment/100)}</b></div>`:""}<div class="line">Extraído <b>${money(total/100)}</b></div><p>${total===p.total?'✓ Conciliado':'Diferença: '+money((p.total-total)/100)+(ok?' — confirmação com ressalva':' — importação bloqueada')}</p>${true?`<details><summary>Diagnóstico de leitura (sem nomes)</summary><textarea readonly style="width:100%;height:180px">${esc(p.diagnostic||window.monoDiagnostic||"Sem texto")}</textarea><button onclick="navigator.clipboard.writeText(preview?.diagnostic||window.monoDiagnostic||'').then(()=>alert('Copiado'))">Copiar diagnóstico</button></details>`:""}<button class="primary wide" ${ok?'':'disabled'} onclick="commitBill()">Confirmar importação</button><button class="wide" onclick="skipBill()">Pular fatura</button>${p.rows.map((r,i)=>`<div class="line"><div>${esc(r.desc)}<br><small>${r.purchase} · ${r.n}/${r.count}</small><br><select onchange="preview.rows[${i}].cat=this.value;preview.rows[${i}].manual=true">${cats.map(c=>`<option ${c===r.cat?'selected':''}>${esc(c)}</option>`).join('')}</select><button onclick="learnCard(${i})">Criar regra</button></div><b>${money(r.cents/100)}</b></div>`).join('')}<button class="primary wide" ${ok?'':'disabled'} onclick="commitBill()">Confirmar importação</button><button class="wide" onclick="skipBill()">Pular fatura</button></section>`
  }
  return html+reconUI()+`<section><h2>Faturas importadas</h2>${bills.slice().sort(reconBillSort).map((b)=>`<div class="line"><div><b>${esc(billDisplayLabel(b))}</b><br><small>${esc(billDisplayMeta(b))}</small></div><b>${money(b.total/100)}</b><button onclick="deleteBill(${bills.indexOf(b)})">×</button></div>`).join('')||'Nenhuma fatura importada.'}</section><section><small>Caixa usa vencimentos previstos, não pagamentos confirmados. Competência estima o total parcelado pelo valor da parcela × quantidade. Lançamentos manuais mantêm suas datas originais. Revise possíveis duplicidades com lançamentos manuais.</small></section>`;
}
async function commitBill(){
  if(!preview||!billAllowed(preview))return;
  let diff=preview.total-billExtracted(preview);
  if(diff&&!confirm('Diferença de '+money(diff/100)+' será registrada como ressalva, sem lançamento fictício. Confirmar?'))return;
  if(preview.advanceInferred&&!confirm('Pagamento antecipado inferido por conciliação exata: '+money(-preview.financialAdjustment/100)+'. Confirme que pertence a esta fatura.'))return;
  preview.reconciliationDifference=diff;
  let bills=(data.bills||[]).filter(b=>!(b.card===preview.card&&b.date===preview.date));
  if(bills.length!==(data.bills||[]).length&&!confirm('Substituir esta fatura já importada?'))return;
  let next={...data,bills:[...bills,preview]};
  try{await persist(next);data=next;nextBill()}catch{alert('Não foi possível salvar a fatura.')}
}
function deleteBill(i){if(confirm('Excluir esta fatura e suas projeções?')){data.bills.splice(i,1);save()}}
function normRule(s){
  return String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim()
}
function learnApply(r,bank){
  if(r.manual)return r;
  if(bank){
    let k=smartKey(r),rules=(data.smartRules||[]).filter(x=>x.key===k);
    if(k&&rules.length===1)return {...r,kind:rules[0].kind,cat:rules[0].cat,smart:true};
  }
  let src=normRule(r.desc),matches=(data.suppliers||[]).filter(f=>f.aliases.some(a=>normRule(a)===src));
  if(matches.length!==1)return r;
  let f=matches[0];
  return {...r,cat:f.cat,supplier:f.name,...(bank&&f.kind?{kind:f.kind}:{})}
}
function masterUIOld(){
  return `<section><h2>Categorias</h2><p>Cadastre categorias ou subcategorias (ex.: Educação / Inglês).</p><button class="primary wide" onclick="newCat()">＋ Nova categoria</button>${cats.map((c,i)=>`<div class="line"><span>${catIcon(c)}${esc(c)}</span><button onclick="editCatVisual(${i})">Ícone</button></div>`).join('')}</section><section><h2>Fornecedores e regras</h2><p>Correspondência exata do histórico normalizado. Regras ambíguas não são aplicadas.</p><button class="primary wide" onclick="editSupplier(-1)">＋ Novo fornecedor</button>${(data.suppliers||[]).map((f,i)=>`<div class="line"><div><b>${esc(f.name)}</b><br><small>${esc(f.cat)} · ${esc(f.kind||'Somente categoria')}</small><br><small>${esc(f.aliases.join(' / '))}</small></div><button onclick="editSupplier(${i})">Editar</button><button onclick="removeSupplier(${i})">×</button></div>`).join('')}<button class="wide" onclick="applyHistory()">Aplicar regras ao histórico não editado</button></section><section><h2>Banco de dados local</h2><p>Cadastros incluídos no backup JSON. Nenhum dado enviado ao servidor.</p><button class="wide" onclick="exportFile(true)">Exportar backup</button></section>`
}
function newCat(){
  let c=prompt('Nome da categoria ou subcategoria');
  if(!c||!c.trim())return;
  data.hiddenCats=(data.hiddenCats||[]).filter(x=>x!==c.trim());
  data.categories=[...new Set([...(data.categories||[]),c.trim()])];
  save()
}
function editSupplier(i,r){
  let f=(data.suppliers||[])[i]||{},name=prompt('Nome do fornecedor',f.name||r?.desc||'');
  if(!name?.trim())return;
  let aliases=prompt('Históricos exatos separados por ponto e vírgula',f.aliases?.join('; ')||r?.desc||'');
  if(!aliases?.trim())return;
  let cat=prompt('Categoria (pode criar uma nova)',f.cat||r?.cat||'Outros');
  if(!cat?.trim())return;
  let kind=prompt('Tipo bancário (opcional): '+bankKinds.join(', '),f.kind||r?.kind||'');
  if(kind===null)return;
  if(kind&&!bankKinds.includes(kind))return alert('Tipo inválido');
  let a=aliases.split(';').map(x=>x.trim()).filter(Boolean);
  if(!a.length)return;
  if(a.some(x=>/^(PIX ENVIADO|PIX RECEBIDO|PIX QR CODE.*|CARTAO VISA ELECTRON)$/i.test(x)))return alert('Use um histórico que identifique o fornecedor, não um tipo genérico.');
  let fs=data.suppliers||[];
  if(fs.some((x,j)=>j!==i&&x.aliases.some(z=>a.some(y=>normRule(y)===normRule(z)))))return alert('Histórico já cadastrado em outro fornecedor');
  let obj={name:name.trim(),aliases:a,cat:cat.trim(),kind};
  data.categories=[...new Set([...(data.categories||[]),obj.cat])];
  if(i<0)fs.push(obj);else fs[i]=obj;
  data.suppliers=fs;
  save()
}
function removeSupplier(i){
  if(confirm('Excluir regra? Lançamentos existentes não serão alterados.')){data.suppliers.splice(i,1);save()}
}
function learnBank(i){
  let r=bankPreview?bankPreview[i]:(data.bank||[]).filter(r=>r.date.startsWith($('month').value))[i];
  if(!r)return;
  if(/^(PIX ENVIADO|PIX RECEBIDO|PIX QR CODE.*|CARTAO VISA ELECTRON)$/i.test(r.desc.trim()))return alert('Histórico genérico: não é seguro criar regra por fornecedor sem identificação.');
  editSupplier(-1,r)
}
function learnCard(i){editSupplier(-1,preview.rows[i])}
function applyHistory(){
  if(!confirm('Aplicar regras aos lançamentos sem edição manual registrada?'))return;
  data.bank=(data.bank||[]).map(r=>learnApply(r,true));
  for(let b of data.bills||[])b.rows=b.rows.map(r=>learnApply(r,false));
  save()
}
function bankAcct(r){return JSON.parse(bankIdentity(r))[0]}
function rememberBank(d,rows){
  let mem={...(d.bankLabels||{})},g=new Map();
  for(let r of rows){let k=bankIdentity(r);if(!g.has(k))g.set(k,[]);g.get(k).push(r)}
  for(let [k,a] of g)if(a.length===1&&a[0].manual&& (d.bank||[]).filter(r=>bankIdentity(r)===k).length===1)mem[k]={cat:a[0].cat,kind:a[0].kind,manual:true,smartProtected:!!a[0].smartProtected,smartKey:smartKey(a[0])};
  return mem
}
function restoreBankLabels(rows,mem){
  let counts=new Map();
  for(let r of rows){let k=bankIdentity(r);counts.set(k,(counts.get(k)||0)+1)}
  return rows.map(r=>{let k=bankIdentity(r);return counts.get(k)===1&&mem[k]?{...r,...mem[k]}:r})
}
async function importSave(next,backup){
  try{if(backup){await persist(data);downloadVault()}await persist(next);data=next;return true}catch(e){alert('Alteração não concluída: '+e.message);return false}
}
function importsUI(){
  let a=data.bank||[],b=data.bills||[],accounts=[...new Set(a.map(bankAcct))];
  return `<section><h2>Central de importações</h2><p>Gerencie seus extratos sem apagar cadastros, regras ou lançamentos manuais.</p><button class="wide" onclick="go(6)">Importar extrato Bradesco</button><button class="wide" onclick="go(5)">Importar faturas de cartões</button></section><section><h2>Extratos bancários</h2><p>${a.length} movimentações em ${accounts.length} conta(s)</p><label>Conta<select id="delAccount"><option value="">Todas</option>${accounts.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select></label><label>De (opcional)<input type="date" id="delFrom"></label><label>Até (opcional)<input type="date" id="delTo"></label><button class="wide" onclick="clearImports('bank')">Excluir extratos selecionados</button></section><section><h2>Faturas</h2><p>${b.length} faturas importadas</p><button class="wide" onclick="go(5)">Gerenciar faturas individuais</button><button class="wide" onclick="clearImports('bills')">Excluir todas as faturas</button></section><section><h2>Reiniciar importações</h2><button class="wide" onclick="clearImports('all')">Excluir todos os extratos e faturas</button><small>Um backup criptografado será solicitado antes de exclusões. Guarde-o em Arquivos.</small></section><section><h2>Histórico a partir da versão 2.6</h2>${(data.importLog||[]).slice().reverse().map(x=>`<div class="line"><div>${esc(x.type)} · ${esc(x.mode)}<br><small>${esc(x.date.slice(0,10))} · ${esc((x.files||[]).join(', '))}</small></div><small>+${x.added||0} / −${x.removed||0}</small></div>`).join('')||'Nenhuma operação registrada nesta versão.'}</section>`
}
async function clearImports(type){
  let a=data.bank||[],b=data.bills||[],acct=$('delAccount')?.value,from=$('delFrom')?.value,to=$('delTo')?.value;
  if(type==='bank'&&from&&to&&from>to)return alert('Período inválido');
  let remove=r=>type==='all'||type==='bank'&&(!acct||bankAcct(r)===acct)&&(!from||r.date>=from)&&(!to||r.date<=to),removed=a.filter(remove),nb=type==='bank'?b:[],n=removed.length+b.length-nb.length;
  if(!n)return alert('Nenhum registro selecionado');
  if(!confirm(`Excluir ${removed.length} movimentações e ${b.length-nb.length} faturas? Cadastros e regras serão mantidos.`))return;
  let next={...data,bank:a.filter(r=>!remove(r)),bills:nb,bankLabels:rememberBank(data,removed),importLog:[...(data.importLog||[]),{date:new Date().toISOString(),type,mode:'exclusão',removed:n}]};
  if(await importSave(next,true)){bankPreview=null;bankRaw=null;preview=null;render()}
}
async function removeBankRow(i){
  let r=(data.bank||[]).filter(r=>r.date.startsWith($('month').value))[i];
  if(!r||!confirm('Excluir esta movimentação?'))return;
  let next={...data,bank:data.bank.filter(x=>x!==r),bankLabels:rememberBank(data,[r])};
  if(await importSave(next,true))render()
}
let bankScope='month',bankFilter='pending',bankSearch='',smartSeed=-1,smartBusy=false;
