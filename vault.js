'use strict';
const VK='mono-vault-v1', enc=new TextEncoder(), dec=new TextDecoder();
let vault=null, secret=null, queue=Promise.resolve(), locking=false, enrolling=false, idle;
const rand=n=>crypto.getRandomValues(new Uint8Array(n)), b64=a=>btoa(Array.from(new Uint8Array(a),x=>String.fromCharCode(x)).join('')), un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
async function aes(raw){return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])}
async function seal(k,bytes){
  let iv=rand(12);
  return {iv:b64(iv),ct:b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,bytes))}
}
async function openSeal(k,o){
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(o.iv)},k,un64(o.ct)))
}
async function passwordKey(p,s){
  let k=await crypto.subtle.importKey('raw',enc.encode(p),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:un64(s),iterations:600000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
function status(s){$('vaultStatus').textContent=s}
let autoAttempted=false;
function vaultError(e,mode){
  console.warn('MONO · desbloqueio',mode,e?.name||'Error');
  if(mode==='bio')return 'Não foi possível usar o Face ID agora. Tente de novo ou entre com a senha.';
  if(e?.name==='OperationError')return 'Senha incorreta ou cofre indisponível. Confira sua senha e tente novamente.';
  if(['Use pelo menos 12 caracteres.','Senhas diferentes.'].includes(e?.message))return e.message;
  return 'Não foi possível abrir o cofre. Tente novamente.'
}
function gate(auto=false){
  document.querySelector('main').hidden=true;
  $('nav').hidden=true;
  $('vaultGate').hidden=false;
  let c=$('vaultControls');
  c.replaceChildren();
  c.className='vaultForm';
  status('');
  let hasBio=!!vault?.bio,p=document.createElement('input');
  p.type='password';
  p.id='vaultPassword';
  p.placeholder=vault?'Digite sua senha':'Mínimo de 12 caracteres';
  p.autocomplete=vault?'current-password':'new-password';
  p.setAttribute('aria-label',vault?'Senha':'Crie uma senha');
  let button=(label,fn,mode,primary)=>{
    let b=document.createElement('button');
    b.type='button';
    b.textContent=label;
    b.className=primary?'primary':'vaultSecondary';
    b.onclick=async()=>{
      if(c.dataset.busy==='1')return;
      c.dataset.busy='1';
      let bs=[...c.querySelectorAll('button')];
      bs.forEach(x=>x.disabled=true);
      status('');
      try{await fn()}catch(e){status(vaultError(e,mode))}finally{delete c.dataset.busy;bs.forEach(x=>x.disabled=false)}
    };
    c.append(b);
    return b
  };
  let bioButton=null;
  if(hasBio){
    bioButton=button('Desbloquear com Face ID / passkey',async()=>{let raw=await bioRaw(vault.bio);await unlockRaw(raw);showApp()},'bio',true);
    bioButton.id='vaultBio';
    let divider=document.createElement('div');
    divider.className='vaultDivider';
    divider.textContent='ou use sua senha';
    c.append(divider)
  }
  let label=document.createElement('label');
  label.htmlFor=p.id;
  label.textContent=vault?'Senha':'Crie uma senha';
  c.append(label,p);
  let repeat=null;
  if(!vault){
    repeat=document.createElement('input');
    repeat.type='password';
    repeat.id='vaultRepeat';
    repeat.autocomplete='new-password';
    repeat.placeholder='Digite a mesma senha novamente';
    const caption=document.createElement('label');
    caption.htmlFor=repeat.id;
    caption.textContent='Confirme a senha';
    c.append(caption,repeat);
  }
  let pwButton=button(vault?'Entrar com senha':'Criar cofre e migrar dados',async()=>{
    let pw=p.value;
    if(!vault){
      if(pw.length<12)throw Error('Use pelo menos 12 caracteres.');
      if(!repeat.value){repeat.focus();status('Confirme a senha no segundo campo.');return}
      if(repeat.value!==pw){repeat.focus(); repeat.select(); throw Error('Senhas diferentes.')}
      let legacy=localStorage.getItem(key);
      let d=legacy?JSON.parse(legacy):{tx:[],bud:{},assets:[],dark:false};
      let raw=rand(32),salt=b64(rand(16)),k=await passwordKey(pw,salt),v={version:1,salt,wrap:await seal(k,raw),payload:await seal(await aes(raw),enc.encode(JSON.stringify(d)))};
      await openSeal(await aes(await openSeal(k,v.wrap)),v.payload);
      localStorage.setItem(VK,JSON.stringify(v));
      localStorage.removeItem(key);
      vault=v;
      secret=raw;
      data=d;
    }else{let raw=await openSeal(await passwordKey(pw,vault.salt),vault.wrap);await unlockRaw(raw)}
    if(repeat)repeat.value='';
    p.value='';
    showApp()
  },'password',!hasBio);
  p.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(repeat&&!repeat.value)repeat.focus();else pwButton.click()}});
  repeat?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();pwButton.click()}});
  let help=document.createElement('p');
  help.className='vaultHelp';
  help.textContent='Sua senha protege os dados criptografados neste dispositivo. Guarde-a e mantenha um backup criptografado: sem a senha e sem acesso a uma passkey válida, não será possível recuperar os dados.';
  c.append(help);
  if(hasBio&&auto&&!autoAttempted&&!document.hidden&&localStorage.getItem('mono-auto-bio')!=='off'){autoAttempted=true;bioButton.click()}else if(!hasBio){p.focus({preventScroll:true})}
}
async function unlockRaw(raw){
  let d=JSON.parse(dec.decode(await openSeal(await aes(raw),vault.payload)));
  validateUnlocked(d);
  secret=raw;
  data=d
}
function validateUnlocked(d){
  if(!d||!Array.isArray(d.tx)||!Array.isArray(d.assets)||!d.bud)throw Error('Dados inválidos.');
}
function showApp(){
  status('');
  $('vaultControls').replaceChildren();
  $('vaultGate').hidden=true;
  document.querySelector('main').hidden=false;
  $('nav').hidden=false;
  locking=false;
  render();
  resetIdle()
}
function bootVault(){
  if(typeof monoDemo!=='undefined'&&monoDemo)return;
  try{
    document.body.classList.toggle('dark',matchMedia('(prefers-color-scheme: dark)').matches);
    if(!crypto.subtle)throw Error('Abra o MONO via HTTPS.');
    vault=JSON.parse(localStorage.getItem(VK));
    gate(true)
  }catch(e){status('Não foi possível abrir o cofre: '+e.message)}
}
function persist(d){
  if(typeof monoDemo!=='undefined'&&monoDemo)return Promise.resolve();
  if(!secret||locking)return Promise.reject(Error('Cofre bloqueado.'));
  let snapshot=JSON.stringify({...d,schemaVersion:2}),raw=secret;
  let job=queue.catch(()=>{}).then(async()=>{
    let v={...vault,payload:await seal(await aes(raw),enc.encode(snapshot))};
    localStorage.setItem(VK,JSON.stringify(v));
    localStorage.setItem('mono-auto-bio',d.noAutoBio?'off':'on');
    vault=v
  });
  queue=job;
  return job
}
async function lockVault(){
  if(typeof monoDemo!=='undefined'&&monoDemo)return monoSwitchDemo();
  if(!secret||locking)return;
  locking=true;
  document.querySelector('main').hidden=true;
  $('nav').hidden=true;
  try{await queue}catch{locking=false;showApp();alert('Falha ao salvar. Faça backup antes de bloquear.');return}
  document.querySelectorAll("dialog").forEach(d=>{if(d.open)d.close()});
  if(typeof auditClearSession==='function')auditClearSession();
  if(typeof benefitFilter!=='undefined')benefitFilter={period:'all',wallet:'',nature:'',cat:'',q:'',weekday:'',hour:'',view:'summary'};
  secret.fill(0);
  secret=null;
  data=null;
  preview=null;
  bankPreview=null;
  $('view').replaceChildren();
  if(typeof monoPrivacyReset==='function')monoPrivacyReset();
  $('cats').replaceChildren();
  $('nav').replaceChildren();
  form.reset();
  if(modal.open)modal.close();
  gate()
}
function resetIdle(){clearTimeout(idle);if(secret)idle=setTimeout(lockVault,60000)}
for(let ev of ['pointerdown','keydown','touchstart'])document.addEventListener(ev,resetIdle,{passive:true});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&secret&&!enrolling){autoAttempted=false;lockVault()}else if(!document.hidden&&!secret&&!locking&&!autoAttempted&&vault?.bio&&localStorage.getItem("mono-auto-bio")!=="off"){autoAttempted=true;let b=$("vaultBio");if(b)b.click()}
});
async function bioRaw(b){
  let c=await navigator.credentials.get({publicKey:{challenge:rand(32),allowCredentials:[{type:'public-key',id:un64(b.id)}],userVerification:'required',extensions:{prf:{eval:{first:un64(b.salt)}}}}});
  let r=c?.getClientExtensionResults()?.prf?.results?.first;
  if(!r)throw Error('PRF indisponível. Use a senha.');
  return openSeal(await aes(r),b.wrap)
}
async function enableBio(){
  if(typeof monoDemo!=='undefined'&&monoDemo)return monoDemoBlocked();
  enrolling=true;
  clearTimeout(idle);
  try{
    if(!secret||!navigator.credentials)throw Error('Passkey indisponível.');
    let salt=rand(32),c=await navigator.credentials.create({publicKey:{challenge:rand(32),rp:{name:'MONO'},user:{id:rand(32),name:'mono-local',displayName:'MONO local'},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'required',userVerification:'required'},extensions:{prf:{eval:{first:salt}}}}});
    let r=c?.getClientExtensionResults()?.prf?.results?.first;
    if(!r){
      let a=await navigator.credentials.get({publicKey:{challenge:rand(32),allowCredentials:[{type:'public-key',id:c.rawId}],userVerification:'required',extensions:{prf:{eval:{first:salt}}}}});
      r=a?.getClientExtensionResults()?.prf?.results?.first
    }
    if(!r||!secret)throw Error('PRF indisponível neste dispositivo. Use a senha.');
    let b={id:b64(c.rawId),salt:b64(salt),wrap:await seal(await aes(r),secret)};
    let check=await bioRaw(b);
    if(!secret||b64(check)!==b64(secret))throw Error('Verificação falhou.');
    await queue;
    let v={...vault,bio:b};
    localStorage.setItem(VK,JSON.stringify(v));
    vault=v;
    alert('Passkey configurada.')
  }catch(e){alert(vaultError(e,'bio'))}finally{enrolling=false;resetIdle();if(document.hidden)lockVault()}
}
async function disableBio(){
  if(typeof monoDemo!=='undefined'&&monoDemo)return monoDemoBlocked();
  await queue;
  let v={...vault};
  delete v.bio;
  localStorage.setItem(VK,JSON.stringify(v));
  vault=v;
  alert('Desbloqueio por passkey removido do MONO.')
}
function downloadVault(source=vault,name='mono-backup-criptografado.json'){
  if(typeof monoDemo!=='undefined'&&monoDemo)return monoDemoBlocked();
  let a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(source)],{type:'application/json'}));
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
async function restoreSecure(e){
  if(typeof monoDemo!=='undefined'&&monoDemo)return monoDemoBlocked();
  try{
    let d=JSON.parse(await e.target.files[0].text());
    if(d.version===1&&d.wrap&&d.payload){
      let p=prompt('Senha do backup');
      if(p===null)return;
      let raw=await openSeal(await passwordKey(p,d.salt),d.wrap);
      d=JSON.parse(dec.decode(await openSeal(await aes(raw),d.payload)));
      raw.fill(0)
    }
    validate(d);
    if(confirm('Substituir dados atuais?')){await replaceVault(d)}
  }catch(e){alert('Não foi possível restaurar: '+e.message)}finally{e.target.value=""}
}
