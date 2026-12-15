const C='mono-v2.27.0'
const assets=['./','./index.html','./vault.js','./benefits.js','./manifest.json','./icon.png','./icon192.png','./apple-touch-icon-282.png','./brand.css','./previsao.css','./icon-maskable.png','./favicon.png','./brand/mono-wordmark-dark.svg','./brand/cat-neutral.svg','./brand/wordmark-light.svg','./brand/cat-happy.svg','./brand/cat-angry.svg','./brand/cat-neutral-light.svg','./brand/mono-icon-dark.svg','./brand/cat-alert-light.svg','./brand/cat-alert.svg','./brand/mono-icon-light.svg','./brand/cat-happy-light.svg','./brand/mono-icon-maskable.svg','./brand/mono-wordmark-light.svg','./brand/cat-angry-light.svg','./brand/wordmark-dark.svg','./recovery.js','./privacy.js','./privacy.css','./app.js','./financial.js','./dashboard.js','./imports.js','./rules.js','./statements.js','./investments.js','./forecast.js','./transactions.js','./audit.js']
self.addEventListener('install',e=>e.waitUntil(
  caches.open(C).then(cache=>cache.addAll(assets.map(path=>new Request(new URL(path,self.location.href),{cache:'reload'}))))
))
self.addEventListener('activate',e=>e.waitUntil(
  caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('mono-v')&&k!==C).map(k=>caches.delete(k))))
))
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return
  e.respondWith(caches.open(C).then(async cache=>
    await cache.match(e.request,{ignoreSearch:true}) || fetch(e.request)))
})
