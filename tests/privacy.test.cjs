const fs=require('node:fs'),vm=require('node:vm'),test=require('node:test'),assert=require('node:assert/strict')
const read=f=>fs.readFileSync(f,'utf8')
function fixture(hash){
 const events={}, calls=[], alerts=[], rendered=[];
 const node={hidden:true,value:'',style:{},dataset:{},classList:{toggle(){},add(){},remove(){}},addEventListener(){},querySelectorAll(){return []},setAttribute(){},getAttribute(){return null}};
 const window={addEventListener(type,fn){events[type]=fn},alert(s){alerts.push(s)},confirm(){return true},prompt(){return null}}
 const loc={href:'https://example.test/mono/'+hash,hash,reload(){calls.push('reload')}}
 const ctx=vm.createContext({URL,console,TextEncoder,TextDecoder,crypto,btoa,atob,Intl,Date,document:{createElement:()=>node,querySelector:()=>node,getElementById:()=>node,body:node,querySelectorAll:()=>[],addEventListener(){}},window,navigator:{},location:loc,history:{replaceState(a,b,url){calls.push(url)}},localStorage:{getItem(){throw Error('refresh must not access vault')},setItem(){throw Error('demo must not persist')},removeItem(){throw Error('demo must not delete storage')}},alert:window.alert,confirm:window.confirm,prompt:window.prompt})
 const run=s=>vm.runInContext(s,ctx)
 const files=[...read('index.html').matchAll(/<script src="([^"]+)"/g)].map(m=>m[1])
 for(const f of [...files.filter(x=>x!=='vault.js'),'vault.js'])vm.runInContext(read(f),ctx,{filename:f})
 return {run,events,calls,alerts}
}
test('demo boots and stays isolated from real vault and recovery',async()=>{
 const {run,events,calls}=fixture('#mono-demo')
 run('render=()=>{}');events.DOMContentLoaded()
 assert.equal(run('secret===null && vault===null && data.bills.length===24 && data.benefits.length===29'),true)
 assert.equal(run('walletBanks.find(bank=>bank[0]==="Santander")[3].join(",")'),"Conta,Cartão 1122,Cartão 3344")
 assert.doesNotThrow(()=>run('validate(data)'))
 await run('(async()=>{data.tx[0].amount=500;await persist(data);await exportFile(true);await replaceVault(data);downloadRecovery();await enableBio();await disableBio();await lockVault()})()')
 assert.ok(calls[0].endsWith('#mono-private'))
 assert.equal(calls[1],'reload')
})
test('monetary masking keeps the real amount intact, including negative and nonbreaking spaces',()=>{
 const {run}=fixture('')
 assert.equal(run('monoMaskString("− R$\u00a01.980,67 e R$ 75,99").includes("1.980,67")'),false)
 assert.equal(run('monoMaskString("− R$\u00a01.980,67 e R$ 75,99").match(/••••/g).length'),2)
 assert.equal(run('money(1980.67).includes("1.980,67")'),true)
})
