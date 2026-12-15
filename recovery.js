// Schema 1 is the original unversioned MONO payload.
function validate(d) {
  const record = x => x && typeof x === 'object' && !Array.isArray(x)
  const reject = field => { throw Error('Backup inválido ou incompatível · ' + field) }
  if (!record(d) || ![1,2].includes(d.schemaVersion ?? 1)) reject('versão')
  if (!record(d.bud) || !Object.values(d.bud).every(Number.isFinite)) reject('orçamento')
  const lists = 'tx assets bank bills benefits categories catOrder hiddenCats bankSnapshots brCoverage cardLinks forecastIgnored forecastRules importLog investOpening investPositions owners smartHistory smartRules suppliers tags'
  for (const k of lists.split(' ')) {
    if ((k in d || ['tx','assets'].includes(k)) && !Array.isArray(d[k])) reject(k)
  }
  const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
    && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v)
  for (const t of d.tx) if (!record(t) || !date(t.date) || !Number.isFinite(t.amount)) reject('lançamento')
  for (const a of d.assets) if (!record(a) || !Number.isFinite(a.amount)) reject('patrimônio')
  for (const b of d.bills || []) if (!record(b) || !Array.isArray(b.rows) || !b.rows.every(record)) reject('fatura')
  for (const b of d.bank || []) if (!record(b) || !date(b.date)) reject('extrato')
  for (const r of d.benefits || []) {
    if (!record(r) || !date(r.date) || typeof r.key !== 'string' || benefitTime(r.time)!==r.time ||
        !benefitKinds.includes(r.kind) || ![r.cents,r.net,r.gross,r.credit].every(Number.isSafeInteger) ||
        r.gross-r.credit!==r.net) reject('benefícios')
  }
}
async function replaceVault(d) {
  if(typeof monoDemo!=='undefined'&&monoDemo)return monoDemoBlocked();
  validate(d)
  const previous = data
  const next = {...d,schemaVersion:2}
  await queue
  if (locking || !secret || data!==previous) throw Error('Sessão alterada.')
  const before = JSON.stringify(vault)
  // Keep a complete encrypted copy, including the original password wrapper.
  localStorage.setItem(VK+'-recovery',before)
  try {
    await persist(next)
    if (data!==previous || locking) throw Error('Sessão alterada.')
    data=next
    render()
  } catch (error) {
    localStorage.setItem(VK,before)
    vault=JSON.parse(before)
    queue=Promise.resolve()
    if (secret && !locking) { data=previous; render() }
    throw error
  }
}
function downloadRecovery(){
  if(typeof monoDemo!=='undefined'&&monoDemo)return monoDemoBlocked();
  const raw=localStorage.getItem(VK+'-recovery')
  if(!raw) return alert('Ainda não há cópia anterior.')
  downloadVault(JSON.parse(raw),'mono-antes-da-restauracao.json')
}
