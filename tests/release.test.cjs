const fs=require('node:fs'), vm=require('node:vm'), test=require('node:test'), assert=require('node:assert/strict')
const read=f=>fs.readFileSync(f,'utf8')
const html=read('index.html')
const files=[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1])
const node={content:{children:[]},value:'',style:{},dataset:{},classList:{toggle(){},add(){},remove(){}},addEventListener(){},querySelectorAll(){return []}}
const store=new Map()
const ctx=vm.createContext({console,TextEncoder,TextDecoder,crypto,btoa,atob,Intl,Date,document:{createElement:()=>node,querySelector:()=>node,getElementById:()=>node,body:node,querySelectorAll:()=>[],addEventListener(){}},window:node,navigator:{},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}})
const run=s=>vm.runInContext(s,ctx)
for(const f of [...files.filter(x=>x!=='vault.js'&&x!=='privacy.js'),'vault.js'])vm.runInContext(read(f),ctx,{filename:f})
run(`
const empty=()=>({tx:[],assets:[],bud:{}})
data=empty()
const header=['DATA','HORA','INSTITUICAO','CARTEIRA','OPERACAO ORIGINAL','ESTABELECIMENTO / DESCRICAO','VALOR (R$)','NATUREZA','DESPESA BRUTA','CREDITO COMPRA','DESPESA LIQUIDA','MES']
const parse=t=>benefitParseRows([header,['2026-12-01',t,'IFOOD BENEFICIOS','A','Compra','Loja',-25,'Despesa',25,0,25,'2026-12']])
const pair=['A','B'].map((wallet,i)=>({wallet,kind:'Transferência interna',date:'2026-12-01',time:'12:00',gross:0,credit:0,cents:i?1000:-1000,net:0,desc:'Transferência',op:'Transferência'}))
`)
test('home sem dados',()=>run('render()'))
test('backup malformado não grava',async()=>{
 await assert.rejects(run('replaceVault({...empty(),benefits:{}})'),/benefits/)
 assert.equal(store.has("mono-vault-v1"),false)
})
test('backup antigo e recuperação criptografada',async()=>{
 await run('(async()=>{secret=rand(32);vault={version:1};await persist(data);await replaceVault({...empty(),benefits:parse("13:00")})})()')
 assert.equal(run('data.schemaVersion'),2)
 assert.equal(await run('(async()=>JSON.parse(dec.decode(await openSeal(await aes(secret),JSON.parse(localStorage.getItem(VK+"-recovery")).payload))).tx.length)()'),0)
})
test('rollback após erro na tela',async()=>{
 const prior=store.get('mono-vault-v1')
 await assert.rejects(run('(()=>{const original=render;render=()=>{render=original;throw Error("falha")};return replaceVault(empty())})()'),/falha/)
 assert.equal(store.get('mono-vault-v1'),prior)
 assert.equal(run('data.benefits.length'),1)
})
for(const t of ['"12:34:59"','45299/86400'])test('duplicidade '+t,()=>assert.equal(run('benefitStats(benefitMerge(parse("12:34:59"),parse('+t+')).rows).net'),2500))
test('último minuto',()=>assert.equal(run('benefitTime(86399/86400)'),'23:59'))
test('carteira filtrada mantém par',()=>{
 assert.match(run("data.benefits=pair;benefitFilter.wallet='A';benefitFilter.view='wallets';benefitUI()"),/1 pares sugeridos · 0 grupos/)
 assert.doesNotMatch(run("benefitFilter.view='review';benefitUI()"),/class="monoentry"/)
})
test('consumo separado',()=>{assert.equal(run('data.benefits=parse("10:00");sum(allTx())'),0);assert.equal(run('sum(benefitExpenses("2026-12"))'),25)})
test('cartão de lançamento',()=>assert.match(run("benefitFilter.wallet='';benefitFilter.view='rows';benefitUI()"),/monoentry/))
test('cache inclui scripts e arquivos existentes',()=>{
 const assets=vm.runInNewContext(read('sw.js')+';assets',{self:{addEventListener(){}}})
 for(const path of assets)assert.ok(fs.existsSync(path),path)
 for(const f of files)assert.ok(assets.includes('./'+f),f)
})
test('seleção explícita mantém compra distinta',async()=>{
 const messages=[]
 ctx.alert=m=>messages.push(m)
 ctx.confirm=m=>{messages.push(m);return true}
 ctx.prompt=()=>'1'
 await run(`data=empty();data.benefits=parse('10:00');benefitImport({files:[{name:'teste.csv',text:async()=>header.join(';')+'\\n01/12/2026;10:00;IFOOD BENEFICIOS;A;Compra;Loja;-25;Despesa;25;0;25;2026-12'}]})`)
 assert.ok(messages.some(x=>x.includes('Prévia dos novos registros')),messages.join(' '))
 assert.equal(run('benefitStats(data.benefits).net'),5000)
 assert.equal(run('new Set(data.benefits.map(r=>r.key)).size'),2)
})
test('transferência e pagamento não duplicam gasto, estorno reduz total',()=>{
 const fixture=`data=empty();data.bank=['Transferência','Pagamento de cartão','Despesa','Reembolso','Receita'].map((kind,i)=>({kind,date:'2026-12-01',cat:'Outros',desc:kind,b:[10000,5000,3500,0,0][i],c:[0,0,0,500,12000][i]}));data.benefits=parse('15:00');JSON.stringify([sum(allTx().filter(t=>t.type==='income')),sum(allTx().filter(t=>t.type==='expense')),sum(benefitExpenses('2026-12'))])`
 assert.equal(run(fixture),'[120,30,25]')
 if(process.env.BASELINE){
   const root=process.env.BASELINE
   const baseline=vm.createContext({...ctx,window:node,document:ctx.document})
   const js=read(root+'/index.html').split('<script>\nconst $=')[1].split('</script>')[0]
   vm.runInContext(read(root+'/benefits.js')+'\nconst $='+js,baseline)
   vm.runInContext('const empty='+run('empty.toString()')+';const header='+run('JSON.stringify(header)')+';const parse='+run('parse.toString()'),baseline)
   assert.equal(vm.runInContext(fixture,baseline),run(fixture))
 }
})
test('estrutura incompatível e data inválida',()=>{
 for(const bad of ['{schemaVersion:3}','{bills:[{}]}','{tx:[{date:"2026-02-30",amount:1}]}','{bank:{}}'])assert.throws(()=>run('validate({...empty(),...'+bad+'})'))
})
test('sem espaço para recuperação não altera o cofre',async()=>{
 const prior=store.get('mono-vault-v1'),save=ctx.localStorage.setItem
 try{
   ctx.localStorage.setItem=()=>{throw Error('quota')}
   await assert.rejects(run('replaceVault(empty())'),/quota/)
   assert.equal(store.get('mono-vault-v1'),prior)
 }finally{ctx.localStorage.setItem=save}
})

test('projeção integrada com 12 meses sem lançamentos',()=>{
 const view=run('data=empty();fcUI()')
 assert.match(view,/12 meses zerados/)
 assert.equal((view.match(/Ver composição/g)||[]).length,12)
 assert.doesNotMatch(view,/NaN|Infinity/)
 assert.match(html,/href="previsao.css"/)
 assert.match(read('sw.js'),/previsao\.css/)
})
test('resultado negativo com acumulado positivo e mês zerado',()=>{
 const view=run(`fcVisual([100,-40,0].map((net,i)=>({net,m:'2027-0'+(i+1),inc:100,out:100-net,acc:i?60:100,x:{inc:100,pi:0,exp:100-net,pe:0}})))`).replaceAll('\u00a0',' ')
 assert.match(view,/Fev 2027 · − R\$ 40,00/)
 assert.match(view,/Fev 2027 · \+ R\$ 60,00/)
 for(const t of ['positivo','negativo','zerado'])assert.ok(view.includes('1 mês '+t))
 assert.match(view,/fcDetail\('2027-02'\)/)
})
test('todos os meses deficitários mantêm escala válida',()=>{
 const view=run(`fcVisual(Array.from({length:12},(_,i)=>({m:'2027-'+String(i+1).padStart(2,'0'),inc:0,out:100,net:-100,acc:-100*(i+1),x:{inc:0,pi:0,exp:100,pe:0}})))`)
 assert.match(view,/12 meses negativos/)
 assert.doesNotMatch(view,/NaN|Infinity|height:-/)
})
