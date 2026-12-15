/* MONO Benefícios: imported documents are processed locally. All amounts are integer cents. */
let benefitFilter={period:'all',wallet:'',nature:'',cat:'',q:'',weekday:'',hour:'',view:'summary'},benefitBusy=false;
const benefitKinds=['Despesa','Crédito de compra','Recarga','Transferência interna'];
const benefitReviewCat='Benefícios a revisar';
const benefitCents=v=>{
  if(typeof v==='string'){v=v.trim().replace(/^R\$\s*/,'');if(v.includes(','))v=v.replace(/\./g,'').replace(',','.');}
  if(v===''||v==null||!Number.isFinite(Number(v)))throw Error('Valor inválido');
  let n=Number(v),c=Math.round(n*100);
  if(!Number.isSafeInteger(c)||Math.abs(n*100-c)>0.001)throw Error('Valor fora do formato de centavos');
  return c
};
function benefitDate(v){
  let d;
  if(typeof v==='number'||/^\d{5}(?:\.\d+)?$/.test(String(v))){d=new Date(Date.UTC(1899,11,30)+Math.floor(Number(v))*86400000).toISOString().slice(0,10)}else{
    let s=String(v).trim(),m=s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    d=m?`${m[3]}-${m[2]}-${m[1]}`:s.slice(0,10)
  }
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d+'T00:00:00Z').toISOString().slice(0,10)!==d)throw Error('Data inválida');
  return d
}
function benefitTime(v){
  if(typeof v==='number'){
    let m=Math.floor(v*1440+1e-8);
    v=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')
  }
  let m=String(v).trim().match(/^(\d{1,2}):(\d{2})(?::[0-5]\d)?$/);
  if(!m||+m[1]>23||+m[2]>59)throw Error('Hora inválida');
  return m[1].padStart(2,'0')+':'+m[2]
}
function benefitNorm(s){
  return String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim()
}
function benefitGuess(desc,wallet){
  let n=benefitNorm(desc);
  if(/BANCO SAFRA|ESTRELA DO LAR/.test(n))return benefitReviewCat;
  if(/99\s*FOOD|RESTAURANTE|PIZZA|BURGER|LANCH|SUSHI|PASTEL|MADERO|SUKIYA|MCDONALD|MC DONALD|SUBWAY|GRILETTO|BOLOS|SALGADOS|COFFEE|PANICENTER|CACAU SHOW|MINEIRO DELIVERY|BAIAO DE DOIS|MILANETTO|CHICKEN|HOT ROLLS|COSTELARIA/.test(n))return 'Alimentação';
  if(/SUPERMERCADO|TAUSTE|CONFIANCA|MERCADO |CARREFOUR|ASSAI|GIGA|PAO DE ACUCAR/.test(n))return 'Mercado';
  if(wallet==='Refeição')return 'Alimentação';
  return benefitReviewCat
}
function benefitIdentity(r){
  return JSON.stringify([r.date,r.time,benefitNorm(r.wallet),benefitNorm(r.op),benefitNorm(r.desc),r.cents,r.kind])
}
function benefitParseRows(a){
  if(!a.length)throw Error('Planilha vazia');
  let h=a[0].map(benefitNorm),cols=['DATA','HORA','INSTITUICAO','CARTEIRA','OPERACAO ORIGINAL','ESTABELECIMENTO / DESCRICAO','VALOR (R$)','NATUREZA','DESPESA BRUTA','CREDITO COMPRA','DESPESA LIQUIDA','MES','PAGINAS PDF','REVISAO'],ix=cols.map(x=>h.indexOf(x));
  if(ix.slice(0,12).some(i=>i<0))throw Error('Cabeçalhos diferentes do relatório iFood Benefícios. Use a aba Movimentações no modelo original.');
  let rows=[],occ=new Map();
  for(let j=1;j<a.length;j++){
    if(a[j].every(x=>x==null||x===''))continue;
    let v=ix.map(i=>a[j][i]);
    try{
      let [date,time,inst,wallet,op,desc,amount,kind,gross,credit,net,month,pages,review]=v;
      date=benefitDate(date);
      time=benefitTime(time);
      if(benefitNorm(inst)!=='IFOOD BENEFICIOS'||!wallet||!op||!desc||!benefitKinds.includes(kind))throw Error('Instituição, natureza ou descrição inválida');
      let cents=benefitCents(amount),g=benefitCents(gross),c=benefitCents(credit),n=benefitCents(net);
      if(String(month)!==date.slice(0,7)||!cents||g<0||c<0||g-c!==n||(kind==='Despesa'&&(cents>=0||g!==-cents||c!==0))||(kind==='Crédito de compra'&&(cents<=0||c!==cents||g!==0))||(['Recarga','Transferência interna'].includes(kind)&&(g||c||n))||(kind==='Recarga'&&cents<=0))throw Error('Valores ou natureza não conciliam');
      let r={date,time,wallet:String(wallet),op:String(op),desc:String(desc),cents,kind,gross:g,credit:c,net:n,pages:String(pages??''),review:String(review??''),cat:n?benefitGuess(String(desc),String(wallet)):'',manual:false};
      let k=benefitIdentity(r),i=(occ.get(k)||0)+1;
      occ.set(k,i);
      r.key=k+'|'+i;
      rows.push(r)
    }catch(e){throw Error('Linha '+(j+1)+': '+e.message)}
  }
  if(!rows.length)throw Error('Nenhuma movimentação encontrada');
  return rows
}
/* Minimal OOXML reader: ZIP central directory + browser decompression, no network requests. */
async function benefitXlsx(buf){
  let u=new Uint8Array(buf),v=new DataView(buf),e=-1;
  for(let i=u.length-22;i>=Math.max(0,u.length-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===u.length){e=i;break}
  if(e<0)throw Error('Arquivo XLSX inválido');
  let p=v.getUint32(e+16,true),entries=new Map(),dec=new TextDecoder();
  for(let i=0;i<v.getUint16(e+10,true);i++){
    if(v.getUint32(p,true)!==0x02014b50)throw Error('Diretório XLSX inválido');
    let nl=v.getUint16(p+28,true),xl=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),name=dec.decode(u.slice(p+46,p+46+nl));
    entries.set(name,{flags:v.getUint16(p+8,true),method:v.getUint16(p+10,true),size:v.getUint32(p+20,true),unpacked:v.getUint32(p+24,true),offset:v.getUint32(p+42,true)});
    p+=46+nl+xl+cl
  }
  async function read(name){
    let x=entries.get(name);
    if(!x)throw Error('Componente XLSX ausente: '+name);
    if(x.flags&1||x.unpacked>15000000||x.size>15000000)throw Error('Componente protegido ou muito grande');
    let o=x.offset;
    if(v.getUint32(o,true)!==0x04034b50)throw Error('Componente XLSX inválido');
    let start=o+30+v.getUint16(o+26,true)+v.getUint16(o+28,true),bytes=u.slice(start,start+x.size);
    if(x.method===8){
      if(typeof DecompressionStream==='undefined')throw Error('Navegador sem leitor XLSX. Exporte a aba Movimentações para CSV.');
      try{
        bytes=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
      }catch{throw Error('Não foi possível descompactar o XLSX neste navegador. Use CSV.')}
    }else if(x.method!==0)throw Error('Compressão XLSX não suportada');
    if(bytes.length!==x.unpacked)throw Error('Componente XLSX incompleto');
    let doc=new DOMParser().parseFromString(dec.decode(bytes),'application/xml');
    if(doc.getElementsByTagName('parsererror').length)throw Error('XML inválido');
    return doc
  }
  let wb=await read('xl/workbook.xml'),sheet=[...wb.getElementsByTagNameNS('*','sheet')].find(x=>benefitNorm(x.getAttribute('name'))==='MOVIMENTACOES');
  if(!sheet)throw Error('Aba Movimentações não encontrada');
  if([...wb.getElementsByTagNameNS('*','workbookPr')].some(x=>['1','true'].includes(x.getAttribute('date1904'))))throw Error('Calendário Excel 1904 não suportado');
  let rel=await read('xl/_rels/workbook.xml.rels'),rid=sheet.getAttribute('r:id'),target=[...rel.getElementsByTagNameNS('*','Relationship')].find(x=>x.getAttribute('Id')===rid)?.getAttribute('Target');
  if(!target)throw Error('Aba sem referência');
  let path=target.startsWith('/')?target.slice(1):'xl/'+target;
  if(!/^xl\/worksheets\/[^/]+\.xml$/.test(path))throw Error('Referência de aba inválida');
  let shared=[];
  if(entries.has('xl/sharedStrings.xml')){
    let ss=await read('xl/sharedStrings.xml');
    shared=[...ss.getElementsByTagNameNS('*','si')].map(x=>[...x.getElementsByTagNameNS('*','t')].map(t=>t.textContent).join(''))
  }
  let xml=await read(path),rows=[];
  for(let row of xml.getElementsByTagNameNS('*','row')){
    let a=[];
    for(let c of row.getElementsByTagNameNS('*','c')){
      let col=(c.getAttribute('r')||'').match(/^[A-Z]+/)?.[0];
      if(!col)continue;
      let j=[...col].reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)-1;
      if(j>100)continue;
      let type=c.getAttribute('t'),val=c.getElementsByTagNameNS('*','v')[0]?.textContent??'';
      a[j]=type==='s'?shared[Number(val)]:type==='inlineStr'?[...c.getElementsByTagNameNS('*','t')].map(t=>t.textContent).join(''):type==='str'||type==='d'?val:val===''?'':Number(val)
    }
    rows.push(Array.from(a,x=>x??''))
  }
  return rows
}
function benefitCsv(text){
  text=text.replace(/^\uFEFF/,'');
  let sep=text.split(/\r?\n/,1)[0].includes(';')?';':',',out=[],row=[],s='',quoted=false;
  for(let i=0;i<text.length;i++){
    let c=text[i];
    if(c==='"'){if(quoted&&text[i+1]==='"'){s+='"';i++}else quoted=!quoted}else if(!quoted&&c===sep){row.push(s);s=''}else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(s);out.push(row);row=[];s=''}else s+=c
  }
  if(quoted)throw Error('CSV com aspas incompletas');
  if(s||row.length){row.push(s);out.push(row)}
  return out
}
function benefitMerge(old,incoming){
  let m=new Map(old.map(r=>[r.key,r]));
  let added=0;
  for(let r of incoming){if(!m.has(r.key)){m.set(r.key,r);added++}}
  return {rows:[...m.values()].sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)),added}
}
async function benefitImport(input){
  if(benefitBusy||!input.files.length)return;
  benefitBusy=true;
  let session=data;
  try{
    let old=session.benefits||[],merged=old,n=0,skipped=[];
    for(let f of input.files){
      if(f.size>15000000)throw Error('Arquivo maior que 15 MB');
      let a=/\.xlsx$/i.test(f.name)?await benefitXlsx(await f.arrayBuffer()):/\.csv$/i.test(f.name)?benefitCsv(await f.text()):null;
      if(!a)throw Error('Selecione XLSX ou CSV');
      let rows=benefitParseRows(a);
      const keys=new Set(merged.map(r=>r.key))
      skipped.push(...rows.filter(r=>keys.has(r.key)))
      n+=rows.length;
      merged=benefitMerge(merged,rows).rows
    }
    if(data!==session)throw Error('Sessão alterada. Reabra o módulo.');
    if(skipped.length && confirm(skipped.length+' coincidências já registradas. Revisar antes de importar? Cancelar mantém a deduplicação automática.')){
      const selection=prompt('Para manter compras distintas, digite os números separados por vírgula. Em branco ignora todas as coincidências.\n'+skipped.map((r,i)=>(i+1)+'. '+dateBr(r.date)+' '+r.time+' '+r.wallet+' '+r.desc+' '+benefitMoney(r.cents)).join('\n'),'')
      if(selection===null)return
      const keep=new Set(selection.split(',').filter(x=>x.trim()).map(Number))
      const keys=new Set(merged.map(r=>r.key))
      const extra=[]
      for(const id of keep){
        if(!Number.isInteger(id)||id<1||id>skipped.length)throw Error('Número de movimentação inválido')
        const row=skipped[id-1],base=benefitIdentity(row)+'|'
        let ordinal=1
        while(keys.has(base+ordinal))ordinal++
        const key=base+ordinal
        keys.add(key)
        extra.push({...row,key})
      }
      merged=benefitMerge(merged,extra).rows
    }
    let add=merged.length-old.length;
    const existing=new Set(old.map(r=>r.key))
    const totals=benefitStats(merged.filter(r=>!existing.has(r.key)))
    if(!confirm(`Prévia dos novos registros
Despesas: ${benefitMoney(totals.gross)}
Créditos: ${benefitMoney(totals.credit)}
Consumo líquido: ${benefitMoney(totals.net)}
Recargas: ${benefitMoney(totals.recharge)}
Grupos a conferir após a importação: ${benefitDuplicateCandidates(merged).length}

${n} movimentações lidas; ${add} novas; ${n-add} já registradas. Importar na carteira separada de benefícios?`))return;
    let next={...data,benefits:merged};
    await persist(next);
    if(data!==session)return;
    data=next;
    render();
    alert(`${add} movimentações novas. Nenhuma alteração em saldos bancários ou resultado em dinheiro.`)
  }catch(e){alert(e.message)}finally{benefitBusy=false;input.value=''}
}
function benefitExpenses(month){
  return (data.benefits||[]).filter(r=>r.net!==0&&(!month||r.date.startsWith(month))).map(r=>({type:'expense',amount:r.net/100,cat:r.cat||benefitReviewCat,date:r.date,benefit:true,sourceRow:r}))
}
function benefitStats(a){
  let gross=0,credit=0,recharge=0,transIn=0,transOut=0,purchases=0;
  for(let r of a){
    gross+=r.gross;
    credit+=r.credit;
    if(r.kind==='Despesa')purchases++;
    if(r.kind==='Recarga')recharge+=r.cents;
    if(r.kind==='Transferência interna'){if(r.cents>0)transIn+=r.cents;else transOut-=r.cents}
  }
  return {gross,credit,net:gross-credit,recharge,transIn,transOut,purchases,delta:recharge+credit-gross+transIn-transOut}
}
function benefitGroups(a,key){
  let m=new Map();
  for(let r of a){let k=key(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}
  return [...m].map(([name,rows])=>({name,rows,...benefitStats(rows)}))
}
function benefitSet(k,v){benefitFilter[k]=v;render()}
function benefitReset(){
  benefitFilter={period:'all',wallet:'',nature:'',cat:'',q:'',weekday:'',hour:'',view:'summary'};
  render()
}
const benefitDays=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
function benefitDay(r){return new Date(r.date+'T12:00:00Z').getUTCDay()}
function benefitRowsFiltered(){
  let f=benefitFilter,m=$('month').value;
  return (data.benefits||[]).filter(r=>(f.period==='all'||r.date.startsWith(f.period==='month'?m:f.period))&&(!f.wallet||r.wallet===f.wallet)&&(!f.nature||r.kind===f.nature)&&(!f.cat||(r.cat||benefitReviewCat)===f.cat)&&(!f.weekday||String(benefitDay(r))===f.weekday)&&(!f.hour||r.time.slice(0,2)===f.hour)&&(!f.q||benefitNorm(r.desc+' '+r.op).includes(benefitNorm(f.q))))
}
function benefitMoney(c){return money(c/100)}
function benefitOpt(a,v){
  return a.map(([k,n])=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(n)}</option>`).join('')
}
function benefitRank(title,groups,metric='net',key=null){
  let a=groups.slice().sort((a,b)=>b[metric]-a[metric]||String(a.name).localeCompare(String(b.name),'pt-BR')),max=Math.max(1,...a.map(x=>Math.abs(x[metric])));
  return `<div class="benefitBlock"><h3>${esc(title)}</h3>${a.map(g=>`<div class="benefitRank"><div><b>${esc(g.name)}</b><small>${g.purchases} compras · ${benefitMoney(g.net)} líquido${g.credit?' · '+benefitMoney(g.credit)+' créditos':''}</small></div><strong>${metric==='purchases'?g.purchases:benefitMoney(g[metric])}</strong></div><div class="bar"><i style="width:${Math.min(100,Math.abs(g[metric])/max*100)}%"></i></div>`).join('')||'<p>Sem registros.</p>'}</div>`
}
function benefitMonthRows(a){
  let g=benefitGroups(a,r=>r.date.slice(0,7)).sort((a,b)=>b.name.localeCompare(a.name));
  return g.map(x=>`<div class="benefitMonth"><b>${esc(monthYearLabel(x.name+'-01'))}</b><div class="benefitMonthGrid"><span>Recargas<br><strong>${benefitMoney(x.recharge)}</strong></span><span>Consumo líquido<br><strong>${benefitMoney(x.net)}</strong></span><span>Variação registrada<br><strong>${benefitMoney(x.delta)}</strong></span></div><small>${x.purchases} compras · ${benefitMoney(x.purchases?Math.round(x.gross/x.purchases):0)} ticket bruto</small></div>`).join('')
}
function benefitTransferStatus(a){
  let groups=benefitGroups(a.filter(r=>r.kind==='Transferência interna'),r=>r.date+' '+r.time+' · '+benefitMoney(Math.abs(r.cents)));
  return groups.map(g=>({ ...g,paired:g.rows.length===2&&g.transIn===g.transOut&&g.transIn>0&&g.rows[0].wallet!==g.rows[1].wallet}));
}
function benefitDuplicateCandidates(a){
  return benefitGroups(a.filter(r=>r.net!==0),r=>JSON.stringify([r.date,r.time,r.wallet,r.cents,r.kind])).filter(g=>g.rows.length>1)
}
let benefitIndices=new WeakMap();
function benefitUI(){
  let all=data.benefits||[];
  benefitIndices=new WeakMap(all.map((r,i)=>[r,i]));
  let a=benefitRowsFiltered(),s=benefitStats(a),f=benefitFilter,sp=a.filter(r=>r.kind==='Despesa'),cons=a.filter(r=>r.net!==0),months=[...new Set(all.map(r=>r.date.slice(0,7)))].sort().reverse(),wallets=[...new Set(all.map(r=>r.wallet))].sort(),categories=[...new Set(all.filter(r=>r.net).map(r=>r.cat||benefitReviewCat))].sort(),shops=benefitGroups(cons,r=>r.desc),hours=benefitGroups(cons,r=>r.time.slice(0,2)+'h'),week=benefitGroups(cons,r=>benefitDays[benefitDay(r)]),days=benefitGroups(cons,r=>r.date),delivery=benefitStats(cons.filter(r=>/99\s*FOOD|IFOOD\s*\*/.test(benefitNorm(r.desc)))),top=shops.slice().sort((a,b)=>b.net-a.net)[0],frequent=shops.slice().sort((a,b)=>b.purchases-a.purchases)[0],peak=hours.slice().sort((a,b)=>b.purchases-a.purchases)[0],peakDay=week.slice().sort((a,b)=>b.purchases-a.purchases)[0],activeDays=new Set(sp.map(r=>r.date)).size,review=a.filter(r=>benefitNeedsReview(r)),visible=new Set(a),pairs=benefitTransferStatus(all).filter(g=>g.rows.some(r=>visible.has(r))),duplicates=benefitDuplicateCandidates(a),sortedPurchases=sp.map(r=>r.gross).sort((a,b)=>a-b),median=sortedPurchases.length?(sortedPurchases[Math.floor((sortedPurchases.length-1)/2)]+sortedPurchases[Math.floor(sortedPurchases.length/2)])/2:0;
  let option=(label,k,arr)=>`<label>${label}<select onchange="benefitSet('${k}',this.value)">${benefitOpt(arr,f[k])}</select></label>`;
  let filters=`<div class="grid benefitFilters">${option('Período','period',[['all','Todo histórico'],['month','Mês do cabeçalho'],...months.map(m=>[m,monthYearLabel(m+'-01')])])}${option('Carteira','wallet',[['','Todas'],...wallets.map(x=>[x,x])])}${option('Natureza','nature',[['','Todas'],...benefitKinds.map(x=>[x,x])])}${option('Categoria','cat',[['','Todas'],...categories.map(x=>[x,x])])}${option('Dia da semana','weekday',[['','Todos'],...benefitDays.map((x,i)=>[String(i),x])])}${option('Hora','hour',[['','Todas'],...Array.from({length:24},(_,i)=>[String(i).padStart(2,'0'),String(i).padStart(2,'0')+'h'])])}</div><label>Estabelecimento<input type="search" value="${esc(f.q)}" placeholder="Buscar descrição" onchange="benefitSet('q',this.value)"></label><button class="wide" onclick="benefitReset()">Limpar filtros</button>`;
  let summary=`<div class="benefitHero"><small>CONSUMO LÍQUIDO · BENEFÍCIOS</small><strong>${benefitMoney(s.net)}</strong><div class="benefitMonthGrid"><span>Recargas<br><b>${benefitMoney(s.recharge)}</b></span><span>Compras brutas<br><b>${benefitMoney(s.gross)}</b></span><span>Créditos<br><b>${benefitMoney(s.credit)}</b></span></div><p>Variação dos registros: ${benefitMoney(s.delta)}. Não representa saldo disponível confirmado.</p></div>`;
  let tabs=[['summary','Resumo'],['shops','Estabelecimentos'],['habits','Hábitos'],['wallets','Carteiras'],['rows','Extrato'],['review','Revisão']];
  let menu=`<div class="benefitTabs">${tabs.map(([k,n])=>`<button class="${f.view===k?'active':''}" onclick="benefitSet('view','${k}')">${n}</button>`).join('')}</div>`;
  let content='';
  if(f.view==='summary'){
    content=`<div class="benefitKpis"><div><small>Compras</small><b>${s.purchases}</b></div><div><small>Ticket médio bruto</small><b>${benefitMoney(s.purchases?Math.round(s.gross/s.purchases):0)}</b></div><div><small>Dias com compras</small><b>${activeDays}</b></div><div><small>Mediana por compra</small><b>${benefitMoney(median)}</b></div><div><small>Estabelecimento de maior consumo</small><b>${esc(top?.name||'—')}</b></div><div><small>Horário mais frequente</small><b>${esc(peak?.purchases?peak.name:'—')}</b></div></div><h3>Evolução mensal</h3>${benefitMonthRows(a)}${benefitRank('Consumo por categoria',benefitGroups(cons,r=>r.cat||benefitReviewCat))}`
  }else if(f.view==='shops'){
    content=`<div class="benefitKpis"><div><small>Descrições distintas</small><b>${shops.length}</b></div><div><small>Mais frequente</small><b>${esc(frequent?.purchases?frequent.name:'—')}</b></div><div><small>Delivery identificado</small><b>${benefitMoney(delivery.net)}</b></div><div><small>Compras identificadas como delivery</small><b>${delivery.purchases}</b></div><div><small>Participação delivery no bruto</small><b>${s.gross?(delivery.gross/s.gross*100).toFixed(1).replace('.',',')+'%':'—'}</b></div><div><small>Top 5 no consumo bruto</small><b>${s.gross?(shops.slice().sort((a,b)=>b.gross-a.gross).slice(0,5).reduce((x,y)=>x+y.gross,0)/s.gross*100).toFixed(1).replace('.',',')+'%':'—'}</b></div></div><p>Estabelecimentos pela descrição original; variantes podem aparecer separadas. Delivery apenas quando identificado no texto.</p>${benefitRank('Ranking por consumo líquido',shops)}${benefitRank('Ranking por frequência',shops,'purchases')}`
  }else if(f.view==='habits'){
    let wk=benefitStats(cons.filter(r=>[0,6].includes(benefitDay(r)))),parts=benefitGroups(cons,r=>{
      let h=+r.time.slice(0,2);
      return h<11?'Manhã · até 10h59':h<15?'Almoço · 11–14h59':h<18?'Tarde · 15–17h59':'Noite · a partir das 18h'
    });
    content=`<div class="benefitKpis"><div><small>Dia da semana mais frequente</small><b>${esc(peakDay?.purchases?peakDay.name:'—')}</b></div><div><small>Consumo aos fins de semana</small><b>${benefitMoney(wk.net)}</b></div><div><small>Maior compra</small><b>${benefitMoney(sortedPurchases.at(-1)||0)}</b></div><div><small>Compras por dia ativo</small><b>${activeDays?(s.purchases/activeDays).toFixed(1).replace('.',','):'—'}</b></div></div>${benefitRank('Frequência por hora',hours,'purchases')}${benefitRank('Consumo por faixa horária',parts)}${benefitRank('Consumo por dia da semana',week)}${benefitRank('Frequência por dia da semana',week,'purchases')}${benefitRank('Datas de maior consumo',days.map(x=>({...x,name:dateBr(x.name)})))}`
  }else if(f.view==='wallets'){
    content=benefitGroups(a,r=>r.wallet).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(x=>`<div class="benefitMonth"><h3>${esc(x.name)}</h3><div class="benefitMonthGrid"><span>Recargas<br><b>${benefitMoney(x.recharge)}</b></span><span>Consumo líquido<br><b>${benefitMoney(x.net)}</b></span><span>Variação registrada<br><b>${benefitMoney(x.delta)}</b></span><span>Transferências recebidas<br><b>${benefitMoney(x.transIn)}</b></span><span>Transferências enviadas<br><b>${benefitMoney(x.transOut)}</b></span></div></div>`).join('')+`<p>Compras com carteiras combinadas ficam no grupo original, pois o relatório não informa a divisão dos valores.</p><h3>Conciliação de transferências</h3><p>${pairs.filter(x=>x.paired).length} pares sugeridos · ${pairs.filter(x=>!x.paired).length} grupos sem par único · saldo no filtro ${benefitMoney(s.transIn-s.transOut)} · pares verificados na base completa.</p>`
  }else if(f.view==='review'){
    content=`<h3>Classificações e conferências</h3><p>${review.length} registros com categoria a revisar ou anotação de conferência. ${duplicates.length} grupos com data, hora, carteira e valor iguais; nenhuma exclusão automática.</p>${review.map(benefitRow).join('')}<h3>Possíveis repetições</h3>${duplicates.map(x=>`<details><summary>${x.rows.length} registros · ${esc(x.rows[0].date)} ${esc(x.rows[0].time)} · ${benefitMoney(Math.abs(x.rows[0].cents))}</summary>${x.rows.filter(r=>visible.has(r)).map(benefitRow).join('')}</details>`).join('')||'<p>Sem candidatos no filtro.</p>'}<h3>Transferências sem par único</h3>${pairs.filter(x=>!x.paired).map(x=>x.rows.filter(r=>visible.has(r)).map(benefitRow).join('')).join('')||'<p>Sem grupos pendentes no filtro.</p>'}`
  }else content=`<h3>${a.length} movimentações</h3>${a.slice().sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)).map(benefitRow).join('')}`;
  return `<section class="benefitPanel"><div class="toolbar"><h2>Benefícios · iFood</h2><button onclick="$('benefitFile').click()">＋ Importar</button></div><input type="file" id="benefitFile" multiple hidden onchange="benefitImport(this)"><p>Carteira de uso restrito, separada do dinheiro e dos investimentos. Importe o XLSX ou CSV da aba Movimentações.</p>${all.length?`<small>${all.length} registros · ${dateBr(all.map(r=>r.date).sort()[0])} a ${dateBr(all.map(r=>r.date).sort().at(-1))}. Cobertura pode ser incompleta.</small>${filters}${summary}${menu}${content}`:'<div class="empty">Nenhum relatório importado.</div>'}</section>`
}
function benefitNeedsReview(r){
  return (r.net!==0&&(!r.cat||r.cat===benefitReviewCat))||(/conferir/i.test(r.review||'')&&!r.reviewConfirmed)
}
function benefitRow(r){
  let i=benefitIndices.get(r) ?? data.benefits.indexOf(r),color=r.cents<0?'finnegative':'finpositive';
  const labels=[r.time,r.wallet,r.kind,r.cat]
  if(r.net && (!r.cat||r.cat===benefitReviewCat))labels.push('Classificar')
  if(/conferir/i.test(r.review||''))labels.push(r.reviewConfirmed?'Conferido':'Conferir documento · '+r.review)
  return monoCard(r.date,r.cat||'Outros',r.desc,labels.filter(Boolean).join(' · '),benefitMoney(r.cents),`${r.net?`<button onclick="benefitEdit(${i})">Categoria</button>`:''}${/conferir/i.test(r.review||'')?`<button onclick="benefitConfirmReview(${i})">${r.reviewConfirmed?'Reabrir revisão':'Marcar conferido'}</button>`:''}<button onclick="benefitOriginal(${i})">Original</button>`,'',r.kind==='Transferência interna'?'':color)
}
function benefitOriginal(i){
  let r=data.benefits?.[i];
  if(r)alert(`${r.date} ${r.time}\n${r.wallet}\n${r.op}: ${r.desc}\n${benefitMoney(r.cents)}\n${r.review||''}\nPáginas de origem: ${r.pages||'Não informadas'}`)
}
async function benefitConfirmReview(i){
  let r=data.benefits?.[i];
  if(!r||benefitBusy)return;
  if(!r.reviewConfirmed&&!confirm('Você conferiu o lançamento com o documento original? A anotação original será preservada.'))return;
  let session=data,next={...data,benefits:data.benefits.map((x,j)=>j===i?{...x,reviewConfirmed:!r.reviewConfirmed}:x)};
  benefitBusy=true;
  try{await persist(next);if(data===session){data=next;render()}}catch(e){alert(e.message)}finally{benefitBusy=false}
}
async function benefitEdit(i){
  let r=data.benefits?.[i];
  if(!r||!r.net)return;
  let options=[...new Set(['Alimentação','Mercado',benefitReviewCat,...cats.filter(c=>catInfo(c).type!=='neutral')])].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  let d=document.createElement('dialog');
  d.innerHTML=`<h2 tabindex="-1">Categoria do benefício</h2><p>${esc(r.desc)}</p><label>Categoria<select>${benefitOpt(options.map(x=>[x,x]),r.cat)}</select></label>${/conferir/i.test(r.review||'')?`<label class="groupCheck"><input type="checkbox" id="benefitChecked" ${r.reviewConfirmed?'checked':''}> Conferi com o documento original</label>`:''}<div class="grid"><button type="button">Cancelar</button><button type="button" class="primary">Salvar</button></div>`;
  document.body.append(d);
  d.onclose=()=>d.remove();
  let [cancel,saveBtn]=d.querySelectorAll('button');
  cancel.onclick=()=>d.close();
  saveBtn.onclick=async()=>{
    let cat=d.querySelector('select').value;
    if(data.benefits?.[i]!==r)return alert('Registro alterado. Reabra.');
    let next={...data,benefits:data.benefits.map((x,j)=>j===i?{...x,cat,manual:true,reviewConfirmed:d.querySelector('#benefitChecked')?.checked??x.reviewConfirmed}:x)};
    try{await persist(next);data=next;d.close();render()}catch(e){alert(e.message)}
  };
  d.showModal();
  d.querySelector('h2').focus()
}
function benefitHome(month,cash){
  let a=benefitExpenses(month),net=sum(a);
  return `<section class="benefitHome"><div class="toolbar"><h2>Consumo total</h2><button onclick="go(10)">Benefícios ›</button></div><div class="line">Pago com dinheiro próprio / cartão <b>${money(cash)}</b></div><div class="line">Pago com benefícios (líquido) <b>${money(net)}</b></div><div class="line"><b>Total de consumo</b><b>${money(cash+net)}</b></div><small>Benefícios incluídos nas categorias abaixo, não no resultado financeiro ou patrimônio. Orçamento em dinheiro permanece separado.</small></section>`
}
function benefitCategoryDetail(i,exact=false){
  let c=cats[i],month=$('month').value,a=benefitExpenses(month).filter(t=>exact?t.cat===c:homeCatPath(t.cat).includes(c));
  if(!a.length)return false;
  let cash=allTx().filter(t=>t.type==='expense'&&t.date.startsWith(month)&&(exact?t.cat===c:homeCatPath(t.cat).includes(c))),d=document.createElement('dialog');
  d.innerHTML=`<div class="toolbar"><h2 tabindex="-1">${esc(c)}</h2><button onclick="this.closest('dialog').close()">Fechar</button></div><div class="line">Dinheiro / cartão <b>${money(sum(cash))}</b></div><div class="line">Benefícios <b>${money(sum(a))}</b></div><div class="line">Consumo total <b>${money(sum(cash)+sum(a))}</b></div><button class="wide" id="benefitCashDetail">Detalhar gastos em dinheiro</button><h3>Compras com benefícios</h3>${a.map(t=>benefitRow(t.sourceRow)).join('')}`;
  document.body.append(d);
  d.onclose=()=>d.remove();
  d.querySelector('#benefitCashDetail').onclick=()=>{d.close();financialOpen('expense',-1,'result',c,exact)};
  d.showModal();
  d.querySelector('h2').focus();
  return true
}
