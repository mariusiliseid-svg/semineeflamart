/* BOKAR România — Noutăți: articole din portal (Firestore, colecția „noutati”, doar cele publicate)
   + articole puse direct în site (/noutati/articole.json). Pozele din portal vin din „noutatiImg”. */
/* Categoriile (secțiunile). Apar pe site doar cele care au cel puțin un articol publicat.
   Ordinea de aici e ordinea filtrelor. Lista e citită și de scripts/build-noutati.mjs (păstrează-o JSON valid). */
const NV_CATS = /*cats*/{
  "produse":   { "nume": "Produse noi",           "url": "produse-noi",           "desc": "Modele noi de focare și sobe BOKAR, accesorii și noutăți din gama disponibilă în România." },
  "tehnic":    { "nume": "Articole tehnice",      "url": "articole-tehnice",      "desc": "Ghiduri tehnice despre focare pe lemne: alegerea puterii, montaj, tiraj, ventilație, întreținere și utilizare corectă." },
  "eveniment": { "nume": "Târguri și evenimente", "url": "targuri-si-evenimente", "desc": "Unde puteți vedea focarele BOKAR: târguri, expoziții și evenimente din România." },
  "proiect":   { "nume": "Proiecte realizate",    "url": "proiecte-realizate",    "desc": "Șeminee realizate cu focare BOKAR de partenerii noștri din toată țara." },
  "media":     { "nume": "Apariții media",        "url": "aparitii-media",        "desc": "BOKAR România în presă, la radio, TV și online." },
  "academie":  { "nume": "Academie",              "url": "academie",              "desc": "Cursuri și instruiri pentru montatori și parteneri BOKAR." },
  "noutate":   { "nume": "Noutăți BOKAR",         "url": "noutati-bokar",         "desc": "Anunțuri și noutăți de la BOKAR România." }
}/*/cats*/;
const NV_CAT = Object.fromEntries(Object.entries(NV_CATS).map(([k,v]) => [k, v.nume]));
const nvCatUrl = k => NV_CATS[k] ? `/noutati/${NV_CATS[k].url}/` : '/noutati/';
const nvCatFromPath = () => { const u = (location.pathname.match(/^\/noutati\/([^\/]+)\/?$/)||[])[1]; return Object.keys(NV_CATS).find(k => NV_CATS[k].url===u) || ''; };
/* filtrele: „Toate” + doar categoriile care au articole */
function nvChips(list, cur){ const ks = Object.keys(NV_CATS).filter(k => list.some(a => a.categorie===k)); if(!ks.length) return '';
  return `<a href="/noutati/"${cur ? '' : ' aria-current="page"'}>Toate</a>` + ks.map(k => `<a href="${nvCatUrl(k)}"${cur===k ? ' aria-current="page"' : ''}>${esc(NV_CATS[k].nume)}</a>`).join(''); }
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
/* butoane de distribuire: copiază linkul, distribuire nativă pe telefon, evenimente în Analytics */
function nvBindShare(root){
  root.querySelectorAll('.nv-share').forEach(box => {
    const url = box.dataset.url, title = box.dataset.title, tr = n => { try{ track('share', { method:n, content_type:'articol', item_id:url }); }catch(e){} };
    box.querySelectorAll('a[data-net]').forEach(a => a.addEventListener('click', () => tr(a.dataset.net)));
    const cp = box.querySelector('[data-copy]'); if(cp) cp.onclick = async () => { try{ await navigator.clipboard.writeText(url); }catch(e){ prompt('Copiază linkul:', url); return; }
      const b = cp.querySelector('b'), t = b.textContent; b.textContent = 'Link copiat'; setTimeout(() => b.textContent = t, 1800); tr('copy'); };
    const nt = box.querySelector('[data-native]'); if(nt && navigator.share){ nt.hidden = false; nt.onclick = () => navigator.share({ title, url }).then(() => tr('native')).catch(() => {}); }
  });
}
(() => { const s = document.createElement('style'); s.textContent = `.nv-share{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:22px 0 4px;font-size:14px}.nv-share>span{color:#6a6a72;font-weight:600;margin-right:2px}.nv-share a,.nv-share button{display:inline-flex;align-items:center;gap:7px;font:inherit;font-size:14px;font-weight:600;color:var(--ink);background:#fff;border:1px solid var(--line);border-radius:999px;padding:7px 14px;cursor:pointer;text-decoration:none;transition:border-color .15s,color .15s}.nv-share a:hover,.nv-share button:hover{border-color:var(--red);color:var(--red)}.nv-share b{font-weight:600}.nv-share [hidden]{display:none}@media(max-width:560px){.nv-share b{display:none}.nv-share a,.nv-share button{padding:9px}}.nv-bc{font-size:14px;color:#6a6a72}.nv-bc a{color:inherit;font-weight:600;text-decoration:none}.nv-bc a:hover{color:var(--red)}.nv-chips a{font-size:14px;font-weight:600;border:1px solid var(--line);background:#fff;border-radius:999px;padding:8px 16px;text-decoration:none;color:var(--ink)}.nv-chips a:hover{border-color:var(--red);color:var(--red)}.nv-chips a[aria-current]{border-color:var(--red);color:var(--red);box-shadow:inset 0 0 0 1px var(--red)}`; document.head.append(s); })();
/* aceleași butoane, pentru articolele afișate dinamic (încă negenerate static) */
function nvShareBox(url, title){ const u = encodeURIComponent(url), t = encodeURIComponent(title);
  return `<div class="nv-share" data-url="${esc(url)}" data-title="${esc(title)}"><span>Distribuie:</span><a href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener" data-net="facebook">Facebook</a><a href="https://wa.me/?text=${t}%20${u}" target="_blank" rel="noopener" data-net="whatsapp">WhatsApp</a><a href="https://www.linkedin.com/sharing/share-offsite/?url=${u}" target="_blank" rel="noopener" data-net="linkedin">LinkedIn</a><button type="button" data-copy><b>Copiază linkul</b></button><button type="button" data-native hidden><b>Distribuie</b></button></div>`; }
