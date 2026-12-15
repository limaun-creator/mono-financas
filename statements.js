function askPDFPassword(label){
  return new Promise(resolve=>{
    let d=document.createElement('dialog'),f=document.createElement('form'),h=document.createElement('p'),p=document.createElement('input'),ok=document.createElement('button'),cancel=document.createElement('button');
    h.textContent=label;
    p.type='password';
    p.autocomplete='off';
    p.required=true;
    ok.textContent='Continuar';
    cancel.type='button';
    cancel.textContent='Cancelar';
    f.append(h,p,ok,cancel);
    d.append(f);
    document.body.append(d);
    let done=false;
    function finish(v){if(done)return;done=true;p.value='';d.close();d.remove();resolve(v)}
    f.onsubmit=e=>{e.preventDefault();finish(p.value)};
    cancel.onclick=()=>finish(null);
    d.oncancel=e=>{e.preventDefault();finish(null)};
    d.addEventListener('close',()=>finish(null));
    d.showModal();
    p.focus()
  })
}
async function openProtectedPDF(lib,f){
  let task=lib.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false}),bank=pdfBankGuess(f.name),tried=false,entered=null,owner=data;
  task.onPassword=async(cb,reason)=>{
    try{
      if(!data||data!==owner){await task.destroy();return}
      if(!tried&&bank&&data.pdfPasswords?.[bank]){tried=true;cb(data.pdfPasswords[bank]);return}
      tried=true;
      entered=await askPDFPassword((reason===2?'Senha incorreta. ':'')+'Senha do PDF: '+f.name);
      if(entered===null||!data||data!==owner){await task.destroy();return}
      cb(entered)
    }catch(e){await task.destroy()}
  };
  let doc=await task.promise;
  if(entered!==null&&data===owner&&confirm('Lembrar esta senha para futuras importações?')){
    if(!bank){
      let choice=prompt('Instituição: '+pdfBanks.map((b,i)=>`${i+1} - ${b}`).join(' / '));
      bank=pdfBanks[Number(choice)-1]
    }
    if(bank&&data===owner){
      let next={...data,pdfPasswords:{...data.pdfPasswords,[bank]:entered}};
      try{await persist(next);if(data===owner)data.pdfPasswords=next.pdfPasswords}catch(e){alert('Não foi possível memorizar a senha.')}
    }
  }
  entered=null;
  return doc
}
function mpPageRows(items){
  let norm=x=>x.str.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  let head=items.find(x=>/^Data$/i.test(norm(x))),id=items.find(x=>/ID da operacao/i.test(norm(x))),desc=items.find(x=>/^Descricao$/i.test(norm(x))),val=items.find(x=>/^Valor$/i.test(norm(x))),saldo=items.find(x=>/^Saldo$/i.test(norm(x)));
  if(!head||!id||!desc||!val||!saldo)return null;
  let X=x=>x.transform[4],Y=x=>x.transform[5],bounds=[(X(head)+X(desc))/2,(X(desc)+X(id))/2,(X(id)+X(val))/2,(X(val)+X(saldo))/2];
  let dates=items.filter(x=>X(x)<bounds[0]&&Y(x)<Y(head)&&/^\d{2}\s*-\s*\d{2}\s*-\s*\d{4}$/.test(norm(x))).sort((a,b)=>Y(b)-Y(a));
  if(!dates.length)return null;
  return dates.map((d,i)=>{
    let top=i?(Y(dates[i-1])+Y(d))/2:Y(d)+12, bottom=i+1<dates.length?(Y(d)+Y(dates[i+1]))/2:Y(d)-12;
    let cols=[[],[],[],[],[]];
    for(let x of items){if(Y(x)>top||Y(x)<=bottom)continue;let c=bounds.filter(b=>X(x)>=b).length;cols[c].push(x)}
    let fields=cols.map(c=>c.sort((a,b)=>Y(b)-Y(a)||X(a)-X(b)).map(x=>x.str.trim()).join(' '));
    fields[0]=fields[0].replace(/\s/g,'');
    fields[2]=fields[2].replace(/\s/g,'');
    for(let j of [3,4])fields[j]=fields[j].replace(/\s/g,'').replace(/R\$/g,'R$ ');
    return fields.join(' ')
  }).join('\n')
}
function santanderLines(pages){
  return pages.map(items=>{
    let groups=[];
    for(let x of items){let g=groups.find(g=>Math.abs(g[0].y-x.y)<1);if(g)g.push(x);else groups.push([x])}
    return groups.sort((a,b)=>b[0].y-a[0].y).map(g=>{
      let end=-100;
      return g.sort((a,b)=>a.x-b.x).map(x=>{let sep=x.x-end>1.5?' ':'';end=x.x+x.width;return sep+x.text}).join('').trim()
    }).join('\n')
  }).join('\n')
}
function parseSantanderBank(t){
  let institution='Santander',m=t.match(/(\d{4})\s+(\d{2}\.\d{6}-\d)/),months=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  if(!m)throw Error('Santander: conta não identificada');
  let account='PDF|ST|'+m[1]+'|'+m[2];
  m=t.match(new RegExp('('+months.join('|')+')/(\\d{4})','i'));
  if(!m)throw Error('Santander: período não identificado');
  let mm=months.indexOf(m[1].toLowerCase())+1,y=m[2],ym=y+'-'+String(mm).padStart(2,'0'),start=ym+'-01',end=ym+'-'+new Date(+y,mm,0).getDate();
  let body=t.split(/Movimentação/i)[1];
  if(!body)throw Error('Santander: tabela não identificada');
  let parts=body.split(/Saldos por Período/i);
  if(parts.length<2)throw Error('Santander: saldos diários ausentes');
  let daily=new Map();
  for(let l of parts[1].split('\n')){
    let a=l.match(/^(\d{2})\s+([\d.,]+-?)(?:\s+[\d.,]+-?){6}$/);
    if(a)daily.set(ym+'-'+a[1],uMoney(a[2]))
  }
  let rows=[],d='',occ={},last=null,opening=null;
  for(let l of parts[0].split('\n')){
    let o=l.match(/SALDO EM \d{2}\/\d{2}\s+([\d.,]+-?)/i);
    if(o){if(!rows.length)opening=uMoney(o[1]);continue}
    let x=l.match(/^(?:(\d{2}\/\d{2})\s+)?(.+?)\s+(\d{5,}|-)\s+([\d.,]+-?)(?:\s+([\d.,]+-?))?$/);
    if(x){
      if(x[1])d=uDate(x[1]+'/'+y);
      if(!d||d<start||d>end)throw Error('Santander: data inválida');
      let v=uMoney(x[4]),k=d+'|'+x[3]+'|'+v;
      last=uRow(account,institution,d,k+'|'+(occ[k]=(occ[k]||0)+1),x[2],v,null);
      last.reported=x[5]?uMoney(x[5]):null;
      rows.push(last)
    }else if(last&&/^(?:\d{2}\/\d{2}\s+UBER|Banco Santander Brasil)/i.test(l)){
      last.detail=l.replace(/^\d{2}\/\d{2}\s+/,'');
      last.desc+=' — '+last.detail;
      if(/UBER/i.test(l))last.cat='Transporte'
    }
  }
  if(!rows.length||!daily.size)throw Error('Santander: movimentações ou saldos ausentes');
  let first=rows[0].date;
  if(!daily.has(first))throw Error('Santander: primeiro saldo diário ausente');
  let inferred=daily.get(first)-rows.filter(r=>r.date===first).reduce((a,r)=>a+r.c-r.b,0);
  if(opening!==null&&opening!==inferred)throw Error('Santander: saldo inicial divergente');
  let run=inferred,seen=new Set();
  for(let i=0;i<rows.length;i++){
    let r=rows[i];
    run+=r.c-r.b;
    r.balance=run;
    if(r.reported!==null&&r.reported!==run)throw Error('Santander: saldo intermediário divergente');
    delete r.reported;
    if(rows[i+1]?.date!==r.date){
      if(daily.get(r.date)!==run)throw Error('Santander: saldo diário divergente '+r.date);
      seen.add(r.date)
    }
  }
  let checkpoint=inferred;
  for(let [day,amount] of [...daily.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
    if(day<start||day>end)throw Error('Santander: dia de saldo inválido');
    if(seen.has(day))checkpoint=rows.filter(r=>r.date===day).at(-1).balance;
    if(amount!==checkpoint)throw Error('Santander: saldo sem movimentação divergente '+day)
  }
  return {institution,account,start,end,asof:end,balance:run,rows}
}
async function unifiedPDF(f,diagnostic=null){
  let lib=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  let doc=await openProtectedPDF(lib,f),lines=[],mpRows=[],mp=false,stPages=[];
  try{
    for(let i=1;i<=doc.numPages;i++){
      let page=await doc.getPage(i),items=(await page.getTextContent()).items.filter(x=>x.str.trim()),groups=[];
      stPages.push(items.map(x=>({text:x.str,x:x.transform[4],y:x.transform[5],width:x.width})));
      if(diagnostic)diagnostic.pages.push({page:i,width:page.getViewport({scale:1}).width,height:page.getViewport({scale:1}).height,items:items.map(x=>({text:x.str,x:x.transform[4],y:x.transform[5],width:x.width,height:x.height}))});
      if(i===1){
        let raw=items.map(x=>x.str).join(' ');
        mp=/DETALHE DOS MOVIMENTOS/i.test(raw)&&/ID da opera/i.test(raw)
      }
      for(let x of items){
        let y=x.transform[5],g=groups.find(g=>Math.abs(g.y-y)<2);
        if(!g){g={y,a:[]};groups.push(g)}
        g.a.push(x)
      }
      lines.push(...groups.sort((a,b)=>b.y-a.y).map(g=>g.a.sort((a,b)=>a.transform[4]-b.transform[4]).map(x=>x.str.trim()).join(' ')));
      if(mp){let r=mpPageRows(items);if(r)mpRows.push(r);else mp=false}
    }
    let text=lines.join('\n');
    if(/EXTRATOCONSOLIDADOINTELIGENTE/i.test(text.replace(/\s/g,'')))return santanderLines(stPages);
    if(mp&&mpRows.length===doc.numPages){
      let h=text.split(/DETALHE DOS MOVIMENTOS/i)[0];
      return h+'\nDETALHE DOS MOVIMENTOS\nData Descrição ID da operação Valor Saldo\n'+mpRows.join('\n')+'\nData de geração:'
    }
    return text
  }finally{await doc.destroy()}
}
function uDate(s){let a=s.split(/[/-]/);return (a[2].length===2?'20':'')+a[2]+'-'+a[1]+'-'+a[0]}
function uMoney(s){return (s.includes('-')?-1:1)*br(s.replace(/[^\d.,]/g,''))}
function uRow(account,institution,date,fitid,desc,v,balance=null){
  let n=normRule(desc),kind=/COFRINHO|CONTA INVESTIMENTO|APLICACAO|RESGATE/.test(n)&&!/LUCRO|REND/.test(n)?'Investimento':/LUCRO|RENDIMENTO|REND PAGO|RECOMPENSA/.test(n)?'Receita':/PAGAMENTO DE FATURA|FATURA PAGA|FAT.CARTAO|ITAU MC/.test(n)?'Pagamento de cartão':/PIX|BOLETO|DEPOSITO/.test(n)?'Revisar':/REEMBOLSO/.test(n)||v>0&&/CORRIDAS/.test(n)?'Reembolso':v<0?'Despesa':'Revisar';
  let cat=/CORRIDAS|UBER/.test(n)?'Transporte':/99FOOD/.test(n)?'Alimentação':kind==='Investimento'||kind==='Receita'?'Investimentos':'Outros';
  let c=Math.max(v,0),b=Math.max(-v,0);
  return {account,institution,date,fitid,doc:fitid,key:JSON.stringify([account,date,fitid,c,b])+'|1',desc,baseDesc:desc,detail:'',c,b,balance,kind,cat,pix:/PIX/.test(n)}
}
function parseItauBank(t){
  t=t.replace(/visualizaç\s*ã\s*o/gi,'visualização').replace(/Posiç\s*ã\s*o/gi,'Posição').replace(/Descriç\s*ã\s*o/gi,'Descrição');
  let ac=t.match(/conta:\s*([\d-]+)/i),p=t.match(/Período de visualização:\s*(\d{2}\/\d{2}\/\d{4})\s+até\s+(\d{2}\/\d{2}\/\d{4})/i);
  if(!ac||!p)throw Error('Itaú: conta ou período não identificado');
  let account='PDF|Itau|'+ac[1],institution='Itaú',start=uDate(p[1]),end=uDate(p[2]),rows=[],marks=[],events=[],occ={},last=null;
  let body=t.split(/Data\s+Lançamentos\s+Descrição\s+Valor \(R\$\)\s+Saldo \(R\$\)/i);
  if(body.length<2)throw Error('Itaú: tabela não identificada');
  for(let l of body.slice(1).join('\n').split(/Posição consolidada/i)[0].trim().split('\n')){
    l=l.trim();
    if(!l)continue;
    let x=l.match(/^(\d{2}\/\d{2}\/\d{4})\s+(.*?)\s*(-?[\d.]+,\d{2})$/);
    if(!x) {
      if(last&&/^(MAIS|CODE)$/i.test(l)){last.desc+=' '+l;continue}
      throw Error('Itaú: linha não reconhecida: '+l)
    }
    let d=uDate(x[1]),desc=x[2].trim(),v=uMoney(x[3]);
    if(!desc){let e={date:d,value:v};marks.push(e);events.push(e);last=null}else{
      if(d<start||d>end)throw Error('Itaú: lançamento fora do período');
      last={date:d,desc,v};
      events.push(last)
    }
  }
  if(!marks.length)throw Error('Itaú: saldos não identificados');
  let first=marks[0],opening=marks.at(-1);
  if(opening.date>=start)throw Error('Itaú: saldo de abertura não identificado');
  let balance=first.value,run=balance,warning='',openingDifference=0;
  if(events[0]!==first)throw Error('Itaú: saldo final não identificado');
  for(let e of events){
    if('value' in e){
      if(e===opening&&rows.length){
        openingDifference=run-e.value;
        if(openingDifference)warning='Itaú: diferença de abertura de '+money(Math.abs(openingDifference)/100)+'. Saldo informado '+money(e.value/100)+', reconstruído '+money(run/100)+'. Nenhum ajuste financeiro será criado.';
      }else if(run!==e.value&&!(e.value>=0&&run===-e.value))throw Error('Itaú: saldo intermediário divergente em '+e.date);
      continue
    }
    let k=e.date+'|'+e.desc+'|'+e.v,r=uRow(account,institution,e.date,k+'|'+(occ[k]=(occ[k]||0)+1),e.desc,e.v,run);
    let pix=e.desc.match(/^PIX RECEBIDO (.+)$/i);
    if(pix&&pix[1]!=='PIX RECEBIDO'){r.baseDesc='PIX RECEBIDO';r.detail=pix[1]}
    rows.push(r);
    run-=e.v;
  }
  if(!rows.length&&marks.length!==1)throw Error('Itaú: extrato vazio inconsistente');
  return {institution,account,start,end,asof:end,balance,opening:opening.value,openingDifference,warning,emptyVerified:!rows.length,rows:rows.reverse()};
}
function parseUnifiedBank(t){
  let institution,account,start,end,balance=null,rows=[],m,emptyVerified=false;
  let add=(d,id,desc,v,b=null)=>rows.push(uRow(account,institution,d,id,desc,v,b));
  let period=(a,b)=>{start=uDate(a);end=uDate(b)};
  let money='-?[\\d.]+,\\d{2}-?';
  if(/ID DA CONTA/i.test(t)&&/cofrinho|Pagamento com Pix|Recompensa/i.test(t)){
    institution='99Pay';
    account='PDF|99Pay|'+t.match(/ID DA CONTA:\s*(\d+)/i)[1];
    m=t.match(/Período:\s*(\d{2}\/\d{2}\/\d{4})\s*até\s*(\d{2}\/\d{2}\/\d{4})/i);
    period(m[1],m[2]);
    for(let x of t.matchAll(/(\d{25,})[ \t]+(?:(.*?)[ \t]+)?(-?[\d.]+,\d{2})\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{2}:\d{2}:\d{2})(?:\s*\n\s*(enviado|recebido))?/gi)){
      let desc=(x[2]||'').trim()||'Pagamento com Pix';
      desc+=(x[6]?' '+x[6]:'');
      add(uDate(x[4]),x[1],desc,uMoney(x[3]))
    }
    if(rows.length!==(t.match(/\b\d{25,}\b/g)||[]).length)throw Error('99Pay: linhas não reconhecidas');
  }
else if(/Conta Digital\s+Clear|Conta Digital\s+Extrato[\s\S]*?clear\.com\.br/i.test(t)){
    institution='Clear';
    t=t.normalize('NFKC').replace(/\u00a0/g,' ');
    let acct=t.match(/\bConta\s*:\s*(\d(?:[ \t]*\d){5,})(?!\d)/i);
    if(!acct)throw Error('Clear: número da conta não identificado no PDF.');
    account='PDF|Clear|'+acct[1].replace(/\s/g,'');
    let header=t.split(/\bData\s+Descri[çc][ãa]o/i)[0].normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    let dates=header.replace(/\s*\/\s*/g,'/');
    let from=dates.match(/\bDe\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i),to=dates.match(/\bAte\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i);
    if(!from||!to)throw Error('Clear: período não identificado no cabeçalho. Confira as datas De e Até no PDF.');
    period(from[1],to[1]);
    if(start>end||[start,end].some(d=>{let x=new Date(d+'T00:00:00Z');return !Number.isFinite(+x)||x.toISOString().slice(0,10)!==d}))throw Error('Clear: período inválido.');
    let bal=t.match(/período\s+filtrado\s*:\s*(-?\s*R\s*\$\s*-?\s*[\d.,]+)/i);
    if(!bal)throw Error('Clear: saldo final não identificado.');
    balance=uMoney(bal[1]);// Read transaction blocks independently of PDF line breaks and split glyphs.
    let body=t.replace(/[\u200b-\u200d\ufeff]/g,'').replace(/[−–]/g,'-').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    body=body.replace(/\s*\/\s*/g,'/').replace(/\s*:\s*(?=\d)/g,':');
    let marker=/(\d{2}\/\d{2}\/\d{2}(?:\d{2})?)\s*(?:as\s*)?(\d{2}:\d{2}:\d{2})/gi;
    let marks=[...body.matchAll(marker)].filter(x=>/as/i.test(x[0])||x[1].length===8);
    for(let i=0;i<marks.length;i++){
      let x=marks[i],block=body.slice(x.index+x[0].length,marks[i+1]?.index??body.length);
      let amounts=[...block.matchAll(/-?\s*R\s*\$\s*-?\s*\d(?:[\d. \t]*\d)?\s*,\s*\d\s*\d/g)];
      if(amounts.length!==2)throw Error('Clear: valores não reconhecidos na movimentação '+x[1]+' '+x[2]);
      let desc=block.slice(0,amounts[0].index).trim().replace(/\s+/g,' ');
      if(!desc)throw Error('Clear: descrição não identificada');
      add(uDate(x[1]),x[1]+' '+x[2],desc,uMoney(amounts[0][0]),uMoney(amounts[1][0]));
    }
    if(!marks.length)throw Error('Clear: datas e horários das movimentações não reconhecidos.');
    if(rows.length!==marks.length)throw Error('Clear: leitura incompleta.');
    if(rows.some(r=>r.date<start||r.date>end))throw Error('Clear: movimentação fora do período informado.');
    rows.sort((a,b)=>a.date.localeCompare(b.date)||a.fitid.slice(-8).localeCompare(b.fitid.slice(-8)));
    for(let i=1;i<rows.length;i++)if(rows[i-1].balance+rows[i].c-rows[i].b!==rows[i].balance)throw Error('Clear: saldo intermediário divergente.');
    if(rows.length&&rows.at(-1).balance!==balance)throw Error('Clear: saldo final divergente.');
  }
else if(/DETALHE DOS MOVIMENTOS/i.test(t)&&/ID da opera[çc][ãa]o/i.test(t)){
    institution='Mercado Pago';
    t=t.normalize('NFKC').replace(/[−–]/g,'-').replace(/\s*-\s*(?=\d{2}-\d{4})/g,'-');
    let ac=t.match(/Conta\s*:\s*(\d+)/i);
    if(!ac)throw Error('Mercado Pago: conta não identificada');
    account='PDF|MP|'+ac[1];
    m=t.match(/De\s+(\d{2}-\d{2}-\d{4})\s+al\s+(\d{2}-\d{2}-\d{4})/i);
    if(!m)throw Error('Mercado Pago: período não identificado');
    period(m[1],m[2]);
    let cash='(?:-?\\s*R\\s*\\$\\s*-?\\s*[\\d.]+\\s*,\\s*\\d{2})';
    let get=(label)=>{
      let x=t.match(new RegExp(label+'\\s*:\\s*('+cash+')','i'));
      if(!x)throw Error('Mercado Pago: '+label+' não identificado');
      return uMoney(x[1])
    };
    balance=get('Saldo final');
    let opening=get('Saldo inicial'),body=t.split(/DETALHE DOS MOVIMENTOS/i)[1].split(/Data de gera[çc][ãa]o/i)[0];
    let pattern=new RegExp('(\\d{2}-\\d{2}-\\d{4})\\s+([\\s\\S]*?)\\s+(\\d{6,})\\s+('+cash+')\\s+('+cash+')','gi');
    for(let x of body.matchAll(pattern)){
      let desc=x[2].replace(/\s+/g,' ').trim();
      if(!desc||/\d{2}-\d{2}-\d{4}/.test(desc))throw Error('Mercado Pago: descrição ou linha incompleta');
      add(uDate(x[1]),x[3],desc,uMoney(x[4]),uMoney(x[5]))
    }
    let count=(body.match(/\b\d{2}-\d{2}-\d{4}\b/g)||[]).length;
    if(rows.length!==count||new Set(rows.map(r=>r.fitid)).size!==rows.length)throw Error('Mercado Pago: leitura incompleta ou IDs repetidos');
    let run=opening;
    for(let r of rows){
      if(r.date<start||r.date>end)throw Error('Mercado Pago: data fora do período');
      run+=r.c-r.b;
      if(run!==r.balance)throw Error('Mercado Pago: saldo intermediário divergente')
    }
    if(run!==balance)throw Error('Mercado Pago: saldo final divergente');
    let credits=get('Entradas'),debits=Math.abs(get('Sa[ií]das'));
    if(rows.reduce((a,r)=>a+r.c,0)!==credits||rows.reduce((a,r)=>a+r.b,0)!==debits)throw Error('Mercado Pago: totais de entradas ou saídas divergentes');
    if(!rows.length){
      if(credits!==0||debits!==0||opening!==balance||!/Data\s+Descri[çc][ãa]o\s+ID da opera[çc][ãa]o\s+Valor\s+Saldo/i.test(body)||body.replace(/Data\s+Descri[çc][ãa]o\s+ID da opera[çc][ãa]o\s+Valor\s+Saldo/i,'').trim())throw Error('Mercado Pago: extrato vazio não confirmado');
      emptyVerified=true;
    }
  }
else if(/Extrato conta corrente/i.test(t)){return parseItauBank(t)}
else if(/EXTRATO CONSOLIDADO INTELIGENTE/i.test(t)){return parseSantanderBank(t)}
else throw Error('Formato de extrato não reconhecido');
  if(!rows.length&&!emptyVerified)throw Error(institution+': nenhuma movimentação reconhecida');
  return {institution,account,start,end,asof:end,balance,emptyVerified,rows:rows.sort((a,b)=>a.date.localeCompare(b.date))}
}
function showImportDiagnostic(report,error){
  report.error=String(error.message||error);
  let d=document.createElement('dialog');
  let h=document.createElement('h2');
  h.textContent='Diagnóstico de importação';
  let p=document.createElement('p');
  p.textContent=report.error+' · '+report.pages.length+' página(s). Nenhum lançamento deste lote foi salvo. O relatório contém dados financeiros do PDF; compartilhe apenas se desejar.';
  let a=document.createElement('textarea');
  a.readOnly=true;
  a.rows=8;
  a.style.width='100%';
  a.value=JSON.stringify(report,null,2);
  let save=document.createElement('button');
  save.textContent='Salvar relatório JSON';
  save.onclick=()=>{
    let u=URL.createObjectURL(new Blob([a.value],{type:'application/json'}));
    let link=document.createElement('a');
    link.href=u;
    link.download='MONO-diagnostico.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(u),30000)
  };
  let copy=document.createElement('button');
  copy.textContent='Selecionar relatório';
  copy.onclick=()=>{a.focus();a.select()};
  let close=document.createElement('button');
  close.textContent='Fechar';
  close.onclick=()=>d.close();
  d.append(h,p,a,save,copy,close);
  d.addEventListener('close',()=>{a.value='';d.remove()},{once:true});
  document.body.append(d);
  d.showModal()
}
async function readUnifiedBank(input){
  let files=[...input.files];
  if(!files.length)return;
  if((bankPreview||ofxDraft)&&!confirm('Descartar a revisão atual e iniciar novo lote?'))return;
  bankPreview=null;
  ofxDraft=null;
  render();
  try{
    let drafts=[],legacy=[];
    for(let f of files){
      if(/\.ofx$/i.test(f.name)){let x=parseOFX(await f.text());x.filename=f.name;drafts.push(x);continue}
      if(/\.csv$/i.test(f.name)){legacy.push(f);continue}
      if(!/\.pdf$/i.test(f.name))throw Error('Formato não suportado: '+f.name);
      let diagnostic={version:'2.25.0-rc.1',file:f.name,pages:[]},t;
      try{t=await unifiedPDF(f,diagnostic);diagnostic.text=t}catch(e){showImportDiagnostic(diagnostic,e);return}
      if(/Bradesco Celular/i.test(t)){legacy.push(f);continue}
      let x;
      try{x=parseUnifiedBank(t)}catch(e){showImportDiagnostic(diagnostic,e);return}
      x.filename=f.name;
      drafts.push(x)
    }
    if(legacy.length&&drafts.length)throw Error('Importe Bradesco separadamente dos outros bancos nesta versão');
    if(legacy.length)return readBank({files:legacy});
    ofxDraft=drafts;
    render()
  }catch(e){alert(e.message)}
}
function parseNuCard(t,name){
  let tag=(s,k)=>(s.match(new RegExp('<'+k+'>\\s*([^<\\r\\n]+)','i'))||[])[1]?.trim()||'';
  if(!/<CCSTMTRS>/i.test(t)||!/NU PAGAMENTOS/i.test(t))throw Error('OFX de cartão não reconhecido');
  let date=name.match(/(\d{4}-\d{2}-\d{2})/)?.[1];
  if(!date)throw Error('Mantenha o nome original da fatura Nubank');
  let cent=x=>{
    if(!/^-?\d+(?:\.\d{1,2})?$/.test(x))throw Error('Valor OFX inválido');
    return Math.round(Number(x)*100)
  };
  let total=-cent(tag(t,'BALAMT')),rows=[],paymentDetails=[];
  for(let m of t.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi)){
    let x=m[1],desc=tag(x,'MEMO'),v=-cent(tag(x,'TRNAMT'));
    if(/Pagamento recebido/i.test(desc)){
      if(v>=0)throw Error('Pagamento Nubank com sinal inválido');
      let d=tag(x,'DTPOSTED');
      paymentDetails.push({date:d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8),amount:-v,fitid:tag(x,'FITID')});
      continue;
    }
    let p=desc.match(/(?: - )?(?:Parcela )?(\d+)\/(\d+)$/i),d=tag(x,'DTPOSTED');
    rows.push({desc:p?desc.slice(0,p.index).trim():desc,cat:'Outros',purchase:d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8),n:p?+p[1]:1,count:p?+p[2]:1,cents:v,fitid:tag(x,'FITID')})
  }
  let gap=rows.reduce((s,r)=>s+r.cents,0)-total,advancePayments=[],matches=[];
  if(gap>1&&paymentDetails.length<=16){
    for(let mask=1;mask<2**paymentDetails.length;mask++){
      let selected=paymentDetails.filter((p,i)=>mask&(1<<i));
      if(selected.reduce((s,p)=>s+p.amount,0)===gap)matches.push(selected);
      if(matches.length>1)break;
    }
    if(matches.length===1)advancePayments=matches[0];
  }
  return {date,card:'NU '+tag(t,'ACCTID'),total,rows,paymentDetails,advancePayments,financialAdjustment:-advancePayments.reduce((s,p)=>s+p.amount,0),advanceInferred:advancePayments.length>0}
}
function parseSTCard(t){
  let due=t.match(/Total a Pagar\s+Vencimento[^\n]*\n(?:[^\n]*\n){0,3}?\s*R\$\s*([\d.,]+)\s+(\d{2}\/\d{2}\/\d{4})/i);
  if(!due)throw Error('Santander: vencimento não identificado');
  let sec=t.split(/Detalhamento da Fatura/i)[1]?.split(/Resumo da Fatura/i)[0]||'',card=sec.match(/\d{4}\s+XXXX\s+XXXX\s+(\d{4})/i);
  if(!card)throw Error('Santander: cartão não identificado');
  let date=uDate(due[2]),rows=[],paymentDetails=[];
  for(let x of sec.matchAll(/^[ \t]*(?:\d+[ \t]+)?(\d{2})\/(\d{2})[ \t]+(.+?)[ \t]+(-?[\d.]+,\d{2})[ \t]*$/gm)){
    if(/PAGAMENTO DE FATURA|DEB AUTOM DE FATURA/i.test(x[3])){
      paymentDetails.push({date:(+date.slice(0,4)-(+x[2]>+date.slice(5,7)?1:0))+'-'+x[2]+'-'+x[1],amount:Math.abs(uMoney(x[4])),desc:x[3]});
      continue;
    }
    let p=x[3].match(/(\d+)\/(\d+)$/),y=+date.slice(0,4)-(+x[2]>+date.slice(5,7)?1:0);
    rows.push({desc:p?x[3].slice(0,p.index).trim():x[3],cat:'Outros',purchase:y+'-'+x[2]+'-'+x[1],n:p?+p[1]:1,count:p?+p[2]:1,cents:uMoney(x[4])})
  }
  let summary=t.split(/Resumo da Fatura/i)[1]?.split(/Saldo total consolidado|Juros e Custo Efetivo/i)[0]||'';
  let get=(label,optional=false)=>{
    let line=summary.split('\n').find(l=>label.test(l));
    if(!line&&optional)return 0;
    let m=line?.match(/-?\s*[\d.]+\s*,\s*\d\s*\d/);
    if(!m)throw Error('Santander: resumo incompleto ('+label.source+')');
    return uMoney(m[0].replace(/\s/g,''))
  };
  let previous=get(/Saldo Anterior/i),payments=get(/Total de pagamentos/i),credits=get(/Total de cr[eé]ditos/i),total=get(/Saldo Desta Fatura/i),domestic=get(/Total Despesas\/D[eé]bitos no Brasil/i),foreign=get(/Total Despesas\/D[eé]bitos no Exterior/i);
  let fees=0;
  for(let [label,desc] of [[/Juros Remunerat[oó]rios/i,'Juros remuneratórios'],[/\bIOF\b/i,'IOF'],[/Juros de Mora/i,'Juros de mora'],[/Multa por Atraso/i,'Multa por atraso']]){
    let amount=get(label,true);
    fees+=amount;
    if(amount)rows.push({desc,cat:'Outros',purchase:date,n:1,count:1,cents:amount,fee:true})
  }
  if(previous+fees+domestic+foreign-payments-credits!==total||Math.max(0,total)!==uMoney(due[1]))throw Error('Santander: resumo não conciliado');
  let diagnostic=summary.trim()+'\nLinhas com data: '+sec.split('\n').filter(l=>/\d{2}\/\d{2}/.test(l)).map(l=>l.replace(/[A-Za-zÀ-ÿ]+/g,'X')).join('\n');
  return {date,card:'ST '+card[1],total,rows,financialAdjustment:previous-payments,paymentDetails,diagnostic}
}
const walletBanks=[['99Pay','99','#FFDB00',['Conta']],['Clear','clear','#1259E8',['Conta']],['Bradesco','B','#CC092F',['Conta','Cartão']],['Itaú','itaú','#EC7000',['Conta','Cartão']],['Mercado Pago','MP','#009EE3',['Conta','Cartão']],['Nubank','nu','#820AD1',['Conta','Cartão']],['Santander','S','#EC0000',['Conta','Cartão 4426','Cartão 0628']]];
let walletYear='';
function walletInstitution(r){return r.institution||'Bradesco'}
function walletCardBank(c){
  return c.startsWith('BR ')?'Bradesco':c.startsWith('MP ')?'Mercado Pago':c.startsWith('NU ')?'Nubank':c.startsWith('ST ')?'Santander':'Itaú'
}
function brCoverageSignature(rows){return JSON.stringify(rows.map(r=>JSON.stringify([bankIdentity(r),r.balance])).sort())}
function brCoverageMonths(start,end){
  let out=[];
  for(let m=start.slice(0,7);m<=end.slice(0,7);){
    let y=+m.slice(0,4),n=+m.slice(5),last=m+'-'+String(new Date(y,n,0).getDate()).padStart(2,'0');
    if(start<=m+'-01'&&end>=last)out.push(m);
    m=n===12?(y+1)+'-01':y+'-'+String(n+1).padStart(2,'0')
  }
  return out
}
function brCoverageValid(m){
  let rows=(data.bank||[]).filter(r=>walletInstitution(r)==='Bradesco'&&r.date.startsWith(m));
  let accounts=[...new Set(rows.map(bankAcct))];
  return accounts.length>0&&accounts.every(a=>(data.brCoverage||[]).some(x=>x.month===m&&x.account===a&&x.signature===brCoverageSignature(rows.filter(r=>bankAcct(r)===a))))
}
async function validateBrCoverage(input){
  let f=input.files[0];
  if(!f)return;
  try{
    if(!/\.csv$/i.test(f.name))throw Error('Selecione o CSV original do Bradesco');
    let rows=fixBalances(parseBank(await f.text()));
    if(bankTotals(rows).gaps)throw Error('Extrato com divergências de saldo');
    let dates=rows.map(r=>r.date).sort(),start=prompt('Início da cobertura indicado na consulta (AAAA-MM-DD)',dates[0]),end=prompt('Fim da cobertura indicado na consulta (AAAA-MM-DD)',dates.at(-1));
    if(!start||!end)return;
    let valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
    if(!valid(start)||!valid(end)||start>dates[0]||end<dates.at(-1)||start>end||end>today())throw Error('Período inválido ou incompatível com o arquivo');
    let account=bankAcct(rows[0]),stored=(data.bank||[]).filter(r=>walletInstitution(r)==='Bradesco'&&bankAcct(r)===account&&r.date>=start&&r.date<=end);
    if(brCoverageSignature(rows)!==brCoverageSignature(stored))throw Error('CSV e registros armazenados não coincidem integralmente. Nenhuma cobertura alterada.');
    let months=brCoverageMonths(start,end).filter(m=>rows.some(r=>r.date.startsWith(m)));
    if(!months.length)throw Error('Nenhum mês integral com registros');
    if(!confirm('Confirmar que o CSV cobre todo o período '+start+' a '+end+'? Meses completos: '+months.join(', ')+'. Nenhuma movimentação será alterada.'))return;
    let coverage=(data.brCoverage||[]).filter(x=>x.account!==account||!months.includes(x.month));
    for(let month of months)coverage.push({account,month,start,end,signature:brCoverageSignature(rows.filter(r=>r.date.startsWith(month)))});
    if(await importSave({...data,brCoverage:coverage},false)){render();alert(months.length+' meses validados. Classificações preservadas.')}
  }catch(e){alert(e.message)}finally{input.value=''}
}
function walletStatus(n,p,m){
  if(n==='Bradesco'&&p==='Conta'&&brCoverageValid(m))return '✓';
  if(p==='Conta'){
    let snaps=(data.bankSnapshots||[]).filter(x=>x.institution===n&&x.start<=m+'-01'&&x.end>=m+'-'+String(new Date(+m.slice(0,4),+m.slice(5),0).getDate()).padStart(2,'0'));
    if(snaps.length)return '✓';
    if((data.bank||[]).some(r=>walletInstitution(r)===n&&r.date.startsWith(m))||(data.bankSnapshots||[]).some(x=>x.institution===n&&x.start.slice(0,7)<=m&&x.end.slice(0,7)>=m))return '◐';
  }else if((data.bills||[]).some(b=>walletCardBank(b.card)===n&&b.date.startsWith(m)&&(p==='Cartão'||b.card.endsWith(p.slice(-4)))))return '✓';
  return (data.walletEmpty||{})[n+'|'+p+'|'+m]?'—':'○'
}
async function walletMonth(n,p,m){
  let status=walletStatus(n,p,m);
  if(status==='✓'||status==='◐'){
    uxChoice[p==='Conta'?6:5]=p==='Conta'?'Classificação':'Faturas importadas';
    go(p==='Conta'?6:5);
    $('month').value=m;
    render();
    return
  }
  if(confirm(n+' · '+p+' · '+m+'\nMarcar ou desmarcar período sem movimentação?')){
    let e={...(data.walletEmpty||{})},k=n+'|'+p+'|'+m;
    if(e[k])delete e[k];else e[k]=true;
    if(await importSave({...data,walletEmpty:e},false))render()
  }
}
function unifiedWallet(){
  let y=walletYear||$('month').value.slice(0,4),months=Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'));
  return `<section><h2>Minha carteira</h2><p>7 instituições · investimentos e reservas primeiro</p><div class="toolbar"><button onclick="walletYear=String(+(${y})-1);render()">‹</button><b>${y}</b><button onclick="walletYear=String(+(${y})+1);render()">›</button></div><p>✓ Cobertura integral informada · ◐ Registros / cobertura parcial · ○ Sem importação · — Sem movimento declarado</p>${walletBanks.map(([n,logo,color,products],i)=>{
    let actual=[...new Set((data.bills||[]).filter(b=>walletCardBank(b.card)===n).map(b=>b.card))];
    let ps=products.flatMap(p=>p==='Cartão'&&actual.length?actual.map(c=>'Cartão '+c.slice(-4)): [p]);
    return `${i===0?'<h3>Investimentos e reservas</h3>':i===2?'<h3>Bancos e cartões</h3>':''}<div style="border-top:1px solid #8884;padding:12px 0"><div style="display:flex;align-items:center;gap:10px"><span style="background:${color};color:${n==='99Pay'?'#111':'white'};border-radius:12px;padding:10px;min-width:44px;text-align:center;font-weight:800">${logo}</span><b>${n}</b></div>${ps.map(p=>`<div style="margin-top:12px"><div style="font-size:13px;font-weight:600;margin-bottom:5px">${esc(p)}</div>${[0,6].map(offset=>`<div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:3px;text-align:center;margin-bottom:5px;font-size:12px">${months.slice(offset,offset+6).map(m=>{
      let v=walletStatus(n,p,y+'-'+m);
      return `<div style="min-width:0"><small>${m}</small><button aria-label="${esc(n+' '+p+' '+y+'-'+m+' '+v)}" style="display:block;width:100%;padding:5px 0;min-width:0;color:${v==='✓'?'#16934a':v==='◐'?'#d58b22':'inherit'}" onclick="walletMonth('${n}','${esc(p)}','${y}-${m}')">${v}</button></div>`
    }).join('')}</div>`).join('')}</div>`).join('')}</div>`
  }).join('')}<label class="wide">Validar cobertura do Bradesco (CSV original)<input class="wide" type="file" onchange="validateBrCoverage(this)"></label></section>`
}
let investPeriod=12,investGroup='institution';
const investTypes=['Reserva remunerada','CDB','LCI/LCA','Tesouro Direto','Ações','FIIs','ETFs','Fundos','Outros'];
const investBanks=['99Pay','Clear','Bradesco','Itaú','Mercado Pago','Nubank','Santander','Outra'];
function investLatest(date){
  let map=new Map();
  for(let p of (data.investPositions||[]).filter(p=>p.date<=date).sort((a,b)=>a.date.localeCompare(b.date)))map.set(JSON.stringify([p.institution,p.type,p.name]),p);
  return [...map.values()]
}
function investDate(){return new Date().toLocaleDateString('sv-SE')}
function investTotal(p){return p.reduce((s,x)=>s+x.value,0)}
function wealthSummary(){
  let end=investDate(),accounts=latestBankPositions();
  let a=[...accounts.values()],cash=a.reduce((s,x)=>s+(Number.isFinite(x.balance)?x.balance:0),0),inv=investFlow(end).total,unknown=a.filter(x=>!Number.isFinite(x.balance)).length;
  return `<section class="wealth"><small>PATRIMÔNIO FINANCEIRO ESTIMADO</small><strong>${money((cash+inv)/100)}</strong><div class="line"><span>Saldo em contas</span><b>${money(cash/100)}</b></div><div class="line"><span>Investimentos</span><b>${money(inv/100)}</b></div><details><summary>Composição dos saldos em contas</summary>${a.map(x=>`<div class="line"><span>${esc(x.name)}<br><small>${bankPositionDate(x)}</small></span><b>${Number.isFinite(x.balance)?money(x.balance/100):'Não informado'}</b></div>`).join('')||'<p>Nenhum saldo importado.</p>'}</details><button class="wide" onclick="go(9)">Detalhar investimentos →</button><p class="wealthMeta">Últimas posições importadas · ${unknown?unknown+' conta(s) sem saldo':'saldos informados'}</p><details class="wealthNote"><summary>Sobre esta estimativa</summary><p>Datas futuras são sinalizadas. Investimentos até a data de referência própria. Não é projeção de caixa. Estimativa bruta: não deduz dívidas e pode incluir sobreposição entre reservas remuneradas e saldos bancários. Investimentos sem cotação de mercado.</p></details></section>`
}
function investSummary(){
  let x=investFlow();
  return `<section><div class="toolbar"><h2>Investimentos</h2><button onclick="go(9)">Ver carteira →</button></div><strong style="font-size:26px">${money(x.total/100)}</strong><p>Posição por movimentações desde 01/01/2026 · sem cotação de mercado.</p></section>`
}
