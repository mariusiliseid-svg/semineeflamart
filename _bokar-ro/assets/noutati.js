/* BOKAR România — Noutăți: articole din portal (Firestore, colecția „noutati”, doar cele publicate)
   + articole puse direct în site (/noutati/articole.json). Pozele din portal vin din „noutatiImg”. */
const NV_CAT = { eveniment:'Evenimente', proiect:'Proiecte', academie:'Academie', media:'Media', noutate:'Noutăți' };
const NV_FS = 'https://firestore.googleapis.com/v1/projects/bokar-crm/databases/(default)/documents';
function nvVal(v){ if(!v) return null; if('stringValue' in v) return v.stringValue; if('booleanValue' in v) return v.booleanValue;
  if('integerValue' in v) return +v.integerValue; if('doubleValue' in v) return v.doubleValue; if('arrayValue' in v) return (v.arrayValue.values||[]).map(nvVal);
  if('mapValue' in v){ const o = {}; Object.entries(v.mapValue.fields||{}).forEach(([k,x]) => o[k] = nvVal(x)); return o; } return null; }
async function nvFromPortal(){
  try{
    const r = await fetch(`${NV_FS}:runQuery?key=${FIREBASE_CONFIG.apiKey}`, { method:'POST', headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ structuredQuery:{ from:[{ collectionId:'noutati' }], where:{ fieldFilter:{ field:{ fieldPath:'publicat' }, op:'EQUAL', value:{ booleanValue:true } } }, limit:200 } }) });
    if(!r.ok) return [];
    return (await r.json()).filter(x => x.document).map(x => { const o = {}; Object.entries(x.document.fields||{}).forEach(([k,v]) => o[k] = nvVal(v)); o.sursa = 'portal'; return o; });
  }catch(e){ return []; }
}
async function nvFromSite(){ try{ const r = await fetch('/noutati/articole.json', { cache:'no-cache' }); return r.ok ? (await r.json()).map(a => Object.assign({ sursa:'site' }, a)) : []; }catch(e){ return []; } }
async function nvAll(){ const [a, b] = await Promise.all([nvFromSite(), nvFromPortal()]);
  const seen = new Set(); return [...a, ...b].filter(x => x.slug && x.titlu && !seen.has(x.slug) && seen.add(x.slug)).sort((x,y) => String(y.data||'').localeCompare(String(x.data||''))); }
const nvImgCache = {};
async function nvImg(a, id){ if(!id) return ''; if(a.sursa==='site') return id; if(nvImgCache[id]) return nvImgCache[id];
  try{ const r = await fetch(`${NV_FS}/noutatiImg/${encodeURIComponent(id)}?key=${FIREBASE_CONFIG.apiKey}`); if(!r.ok) return '';
    const j = await r.json(); return nvImgCache[id] = nvVal((j.fields||{}).d) || ''; }catch(e){ return ''; } }
const nvLuni = ['ianuarie','februarie','martie','aprilie','mai','iunie','iulie','august','septembrie','octombrie','noiembrie','decembrie'];
const nvData = d => { const m = String(d||'').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${+m[3]} ${nvLuni[+m[2]-1]} ${m[1]}` : ''; };
function nvRezumat(a){ if(a.rezumat) return a.rezumat; const t = String(a.text||'').replace(/^##\s+/gm,'').replace(/\*\*/g,'').replace(/^-\s+/gm,'').replace(/\s+/g,' ').trim(); return t.length>170 ? t.slice(0,165).replace(/\s\S*$/,'')+'…' : t; }
/* text simplu → HTML: paragrafe, ## subtitlu, - listă, **îngroșat** (totul escapat întâi) */
function nvText(t){
  const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  return String(t||'').replace(/\r/g,'').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean).map(b => {
    if(/^##\s+/.test(b)) return `<h2>${inl(b.replace(/^##\s+/,''))}</h2>`;
    const L = b.split('\n'); if(L.every(l => /^-\s+/.test(l))) return `<ul>${L.map(l => `<li>${inl(l.replace(/^-\s+/,''))}</li>`).join('')}</ul>`;
    return `<p>${L.map(inl).join('<br>')}</p>`; }).join('');
}
function nvCard(a){ return `<a class="card nv-card" href="/noutati/${encodeURIComponent(a.slug)}/">
  <div class="ph nv-ph"><img data-nvimg="${esc(a.slug)}" alt="${esc(a.titlu)}" loading="lazy"><span class="tag">${esc(NV_CAT[a.categorie]||'Noutăți')}</span></div>
  <div class="cb"><span class="meta">${esc(nvData(a.data))}</span><h3>${esc(a.titlu)}</h3><p class="nv-rez">${esc(nvRezumat(a))}</p></div></a>`; }
async function nvFillImgs(root, list){ for(const el of root.querySelectorAll('[data-nvimg]')){ const a = list.find(x => x.slug===el.dataset.nvimg); const s = a && await nvImg(a, a.coperta); if(s) el.src = s; else el.closest('.nv-ph').classList.add('nv-noimg'); } }
