/* BOKAR România — generează pagini statice pentru Noutăți, la fiecare publicare pe Netlify.
   Surse: /noutati/articole.json (articole puse direct în site) + Firestore „noutati” (publicat==true, din portal).
   Rezultat: /noutati/<slug>/index.html cu SEO complet (titlu, descriere, canonical, Open Graph, schema Article),
   lista /noutati/ pre-randată, pozele din portal salvate ca fișiere și sitemap.xml actualizat.
   Nu oprește niciodată publicarea: dacă ceva nu merge, site-ul rămâne cu varianta dinamică. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://bokar.ro';
const P = (...a) => path.join(ROOT, ...a);
const rd = f => fs.readFileSync(P(f), 'utf8');
const log = (...a) => console.log('[noutati]', ...a);

/* categoriile vin din assets/noutati.js (o singură listă pentru site și pentru generator) */
const NV_CATS = JSON.parse((fs.readFileSync(P('assets/noutati.js'), 'utf8').match(/\/\*cats\*\/([\s\S]*?)\/\*\/cats\*\//)||[])[1] || '{}');
const NV_CAT = Object.fromEntries(Object.entries(NV_CATS).map(([k,v]) => [k, v.nume]));
const catUrl = k => NV_CATS[k] ? `/noutati/${NV_CATS[k].url}/` : '/noutati/';
const CAT_URLS = new Set(Object.values(NV_CATS).map(v => v.url).concat(['img', 'articol.html', 'articole.json']));
const LUNI = ['ianuarie','februarie','martie','aprilie','mai','iunie','iulie','august','septembrie','octombrie','noiembrie','decembrie'];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const dataRo = d => { const m = String(d||'').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${+m[3]} ${LUNI[+m[2]-1]} ${m[1]}` : ''; };
const zi = d => (String(d||'').match(/^\d{4}-\d{2}-\d{2}/)||[''])[0];
const slugOk = s => /^[a-z0-9][a-z0-9-]{0,120}$/.test(String(s||''));
const rezumat = a => { if(a.rezumat) return a.rezumat; const t = String(a.text||'').replace(/^##\s+/gm,'').replace(/\*\*/g,'').replace(/^-\s+/gm,'').replace(/\s+/g,' ').trim(); return t.length>170 ? t.slice(0,165).replace(/\s\S*$/,'')+'…' : t; };
function textHtml(t){
  const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  return String(t||'').replace(/\r/g,'').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean).map(b => {
    if(/^##\s+/.test(b)) return `<h2>${inl(b.replace(/^##\s+/,''))}</h2>`;
    const L = b.split('\n'); if(L.every(l => /^-\s+/.test(l))) return `<ul>${L.map(l => `<li>${inl(l.replace(/^-\s+/,''))}</li>`).join('')}</ul>`;
    return `<p>${L.map(inl).join('<br>')}</p>`; }).join('\n');
}

/* ---------- Firestore (REST, cheia publică a site-ului) ---------- */
const apiKey = (rd('assets/site.js').match(/apiKey:\s*'([^']+)'/)||[])[1];
const FS = 'https://firestore.googleapis.com/v1/projects/bokar-crm/databases/(default)/documents';
function val(v){ if(!v) return null; if('stringValue' in v) return v.stringValue; if('booleanValue' in v) return v.booleanValue;
  if('integerValue' in v) return +v.integerValue; if('doubleValue' in v) return v.doubleValue; if('timestampValue' in v) return v.timestampValue;
  if('arrayValue' in v) return (v.arrayValue.values||[]).map(val);
  if('mapValue' in v){ const o = {}; Object.entries(v.mapValue.fields||{}).forEach(([k,x]) => o[k] = val(x)); return o; } return null; }
async function fromPortal(){
  if(!apiKey) return [];
  try{
    const r = await fetch(`${FS}:runQuery?key=${apiKey}`, { method:'POST', headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ structuredQuery:{ from:[{ collectionId:'noutati' }], where:{ fieldFilter:{ field:{ fieldPath:'publicat' }, op:'EQUAL', value:{ booleanValue:true } } }, limit:300 } }),
      signal: AbortSignal.timeout(15000) });
    if(!r.ok){ log('Firestore a răspuns', r.status, '(regulile pentru „noutati” sunt adăugate?)'); return []; }
    return (await r.json()).filter(x => x.document).map(x => { const o = {}; Object.entries(x.document.fields||{}).forEach(([k,v]) => o[k] = val(v)); o.sursa = 'portal'; return o; });
  }catch(e){ log('Firestore indisponibil:', e.message); return []; }
}
/* poză din portal (data URL în noutatiImg) → fișier /noutati/img/p-<id>.jpg */
async function portalImg(id){
  if(!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return '';
  const rel = `/noutati/img/p-${id}.jpg`, f = P(rel);
  if(fs.existsSync(f)) return rel;
  try{
    const r = await fetch(`${FS}/noutatiImg/${id}?key=${apiKey}`, { signal: AbortSignal.timeout(15000) }); if(!r.ok) return '';
    const d = val(((await r.json()).fields||{}).d) || ''; const m = d.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/); if(!m) return '';
    fs.mkdirSync(path.dirname(f), { recursive:true }); fs.writeFileSync(f, Buffer.from(m[2], 'base64')); return rel;
  }catch(e){ return ''; }
}
/* dimensiunile unui JPEG/PNG local (pentru width/height și og:image) */
function imgSize(rel){
  try{ const b = fs.readFileSync(P(rel));
    if(b[0]===0x89 && b[1]===0x50) return { w:b.readUInt32BE(16), h:b.readUInt32BE(20) };
    let i = 2; while(i < b.length){ if(b[i]!==0xFF){ i++; continue; } const m = b[i+1], L = b.readUInt16BE(i+2);
      if(m>=0xC0 && m<=0xCF && ![0xC4,0xC8,0xCC].includes(m)) return { h:b.readUInt16BE(i+5), w:b.readUInt16BE(i+7) }; i += 2 + L; }
  }catch(e){} return null;
}

/* ---------- butoane de distribuire ---------- */
function shareHtml(url, titlu){
  const u = encodeURIComponent(url), t = encodeURIComponent(titlu);
  const ic = {
    fb:'<path d="M14 8h3V4h-3c-2.8 0-4.5 1.8-4.5 4.6V11H7v4h2.5v9h4v-9h3l.5-4h-3.5V8.9c0-.6.3-.9 1-.9z"/>',
    wa:'<path d="M12 2.5A9.4 9.4 0 0 0 3.9 16.7L2.6 21.5l4.9-1.3A9.4 9.4 0 1 0 12 2.5zm0 17.1c-1.4 0-2.8-.4-4-1.1l-.3-.2-2.9.8.8-2.8-.2-.3a7.7 7.7 0 1 1 6.6 3.6zm4.2-5.8c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.2-.3.2-.5.1a6.3 6.3 0 0 1-3.1-2.7c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.7-1.7c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 5 5 0 0 0 1 2.6 11.3 11.3 0 0 0 4.3 3.8c1.6.7 2.2.7 3 .6.5-.1 1.4-.6 1.6-1.1.2-.6.2-1 .1-1.1l-.5-.3z"/>',
    in:'<path d="M5.3 8.5h3.4V20H5.3zM7 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM10.8 8.5H14v1.6c.5-.9 1.6-1.8 3.3-1.8 3.5 0 4.2 2.3 4.2 5.3V20h-3.4v-5.6c0-1.3 0-3-1.8-3s-2.1 1.4-2.1 2.9V20h-3.4z"/>',
    ln:'<path d="M10.6 13.4a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1M13.4 10.6a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    sh:'<path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  const svg = k => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">${ic[k]}</svg>`;
  return `<div class="nv-share" data-url="${esc(url)}" data-title="${esc(titlu)}"><span>Distribuie:</span>
  <a href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener" aria-label="Distribuie pe Facebook" data-net="facebook">${svg('fb')}<b>Facebook</b></a>
  <a href="https://wa.me/?text=${t}%20${u}" target="_blank" rel="noopener" aria-label="Trimite pe WhatsApp" data-net="whatsapp">${svg('wa')}<b>WhatsApp</b></a>
  <a href="https://www.linkedin.com/sharing/share-offsite/?url=${u}" target="_blank" rel="noopener" aria-label="Distribuie pe LinkedIn" data-net="linkedin">${svg('in')}<b>LinkedIn</b></a>
  <button type="button" data-copy aria-label="Copiază linkul">${svg('ln')}<b>Copiază linkul</b></button>
  <button type="button" data-native hidden aria-label="Distribuie">${svg('sh')}<b>Distribuie</b></button></div>`;
}

/* ---------- pagina articolului ---------- */
const tpl = rd('noutati/articol.html');
const headStyles = (tpl.match(/<link rel="preconnect"[\s\S]*?<\/style>/)||[''])[0];
const bodyTop = (tpl.match(/<body>[\s\S]*?<main>/)||[''])[0];
const bodyBottom = (tpl.match(/<\/main>[\s\S]*?<script src="\/assets\/site\.js[^"]*"><\/script>/)||[''])[0];
const ldJson = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g,'\\u003c')}</script>`;

function articlePage(a, img){
  const url = `${SITE}/noutati/${a.slug}/`, desc = rezumat(a), titlu = `${a.titlu} | BOKAR România`;
  const ogRel = img.og || img.cover, cover = ogRel ? SITE + ogRel : `${SITE}/img/int-colt.jpg`, sz = ogRel ? imgSize(ogRel) : null, hsz = img.cover ? imgSize(img.cover) : null;
  const d = zi(a.data) || zi(a.createdAt) || new Date().toISOString().slice(0,10), mod = zi(a.actualizat) || zi(a.updatedAt) || d;
  const cat = NV_CAT[a.categorie] || 'Noutăți';
  const ld = [
    { '@context':'https://schema.org', '@type': a.categorie==='media' ? 'NewsArticle' : 'BlogPosting', headline: a.titlu.slice(0,110), description: desc,
      image: [...new Set([cover, ...(img.cover ? [SITE + img.cover] : []), ...img.poze.map(p => SITE + p)])], datePublished: d, dateModified: mod, inLanguage:'ro-RO', articleSection: cat,
      mainEntityOfPage: { '@type':'WebPage', '@id': url }, url,
      author: { '@type':'Organization', name:'BOKAR România', url: SITE }, publisher: { '@id': `${SITE}/#org` } },
    { '@context':'https://schema.org', '@type':'BreadcrumbList', itemListElement: [
      { '@type':'ListItem', position:1, name:'Acasă', item: SITE + '/' },
      { '@type':'ListItem', position:2, name:'Noutăți', item: SITE + '/noutati/' },
      ...(NV_CATS[a.categorie] ? [{ '@type':'ListItem', position:3, name: cat, item: SITE + catUrl(a.categorie) }] : []),
      { '@type':'ListItem', position: NV_CATS[a.categorie] ? 4 : 3, name: a.titlu, item: url } ] },
    { '@context':'https://schema.org', '@type':'Organization', '@id': `${SITE}/#org`, name:'BOKAR România', url: SITE, logo: `${SITE}/img/logo-bokar.png`,
      email:'contact@flamart.ro', telephone:'+40757355813', brand: { '@type':'Brand', name:'BOKAR' } }
  ];
  const hero = img.cover ? `<img class="nv-hero" src="${esc(img.cover)}" alt="${esc(a.titlu)}"${hsz ? ` width="${hsz.w}" height="${hsz.h}"` : ''} fetchpriority="high">` : '';
  const gal = img.poze.length ? `<div class="nv-gal">${img.poze.map(p => `<a href="${esc(p)}" target="_blank" rel="noopener"><img src="${esc(p)}" alt="${esc(a.titlu)}" loading="lazy"></a>`).join('')}</div>` : '';
  return `<!doctype html>
<html lang="ro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titlu)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#aa394b">
<meta property="og:type" content="article"><meta property="og:locale" content="ro_RO"><meta property="og:site_name" content="BOKAR România">
<meta property="og:title" content="${esc(a.titlu)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}"><meta property="og:image" content="${esc(cover)}">${sz ? `<meta property="og:image:width" content="${sz.w}"><meta property="og:image:height" content="${sz.h}">` : ''}<meta property="og:image:alt" content="${esc(a.titlu)}">
<meta property="article:published_time" content="${d}"><meta property="article:modified_time" content="${mod}"><meta property="article:section" content="${esc(cat)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(a.titlu)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(cover)}">
<link rel="icon" href="/img/logo-icon.png" type="image/png">
${headStyles}
${ld.map(ldJson).join('\n')}
</head>
${bodyTop.replace(/<body>/, '<body>')}
  <section class="sec" style="padding-top:48px"><div class="wrap">
    <nav class="nv-bc" aria-label="Breadcrumb"><a href="/">Acasă</a> › <a href="/noutati/">Noutăți</a> › <a href="${catUrl(a.categorie)}">${esc(cat)}</a></nav>
    <article class="nv-art">
      <span class="eyebrow" style="color:var(--red);display:block;margin-top:20px"><a href="${catUrl(a.categorie)}" style="color:inherit;text-decoration:none">${esc(cat)}</a> · <time datetime="${d}">${esc(dataRo(d))}</time></span>
      <h1 style="font-size:clamp(30px,4vw,46px);font-weight:800;margin:10px 0 0;text-wrap:balance">${esc(a.titlu)}</h1>
      ${shareHtml(url, a.titlu)}
      ${hero}
      <div style="margin-top:20px">
${textHtml(a.text)}
      </div>
      ${gal}
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:36px"><button class="btn btn-red" type="button" data-ask="Am citit articolul „${esc(a.titlu)}” și aș vrea o ofertă. ">Cere o ofertă</button><a class="btn btn-line" href="/focare/">Vezi focarele</a></div>
      ${shareHtml(url, a.titlu)}
    </article>
    <p style="margin-top:40px"><a href="/noutati/" class="muted" style="font-weight:600;text-decoration:none">← Toate noutățile</a></p>
  </div></section>
${bodyBottom}
<script src="/assets/noutati.js?v=nv2"></script>
<script>document.querySelectorAll('[data-ask]').forEach(b => b.onclick = () => { openLead(null, b.dataset.ask); const v = document.getElementById('lmVar'); if(v) v.value = ''; }); nvBindShare(document);</script>
</body>
</html>
`;
}

function card(a, cover){
  return `<a class="card nv-card" href="/noutati/${a.slug}/">
  <div class="ph nv-ph${cover ? '' : ' nv-noimg'}"><img${cover ? ` src="${esc(cover)}"` : ''} data-nvimg="${esc(a.slug)}" alt="${esc(a.titlu)}" loading="lazy"><span class="tag">${esc(NV_CAT[a.categorie]||'Noutăți')}</span></div>
  <div class="cb"><span class="meta">${esc(dataRo(a.data))}</span><h3>${esc(a.titlu)}</h3><p class="nv-rez">${esc(rezumat(a))}</p></div></a>`;
}

/* ---------- main ---------- */
async function main(){
  let site = [];
  try{ site = JSON.parse(rd('noutati/articole.json')).map(a => Object.assign({ sursa:'site' }, a)); }catch(e){ log('articole.json invalid:', e.message); }
  const portal = await fromPortal();
  const seen = new Set();
  const all = [...site, ...portal].filter(a => { if(CAT_URLS.has(a.slug)){ log('slug rezervat pentru o categorie, sărit:', a.slug); return false; } return slugOk(a.slug) && a.titlu && !seen.has(a.slug) && seen.add(a.slug); })
    .sort((x,y) => String(y.data||'').localeCompare(String(x.data||'')));
  log(`${site.length} din site, ${portal.length} din portal → ${all.length} articole`);

  const covers = {};
  for(const a of all){
    const im = async id => a.sursa==='site' ? (String(id||'').startsWith('/') ? id : '') : await portalImg(id);
    const img = { og: a.sursa==='site' && String(a.og||'').startsWith('/') ? a.og : '', cover: await im(a.coperta), poze: (await Promise.all((a.poze||[]).map(im))).filter(Boolean) };
    covers[a.slug] = img.cover;
    const dir = P('noutati', a.slug); fs.mkdirSync(dir, { recursive:true });
    fs.writeFileSync(path.join(dir, 'index.html'), articlePage(a, img));
  }

  /* lista /noutati/ și paginile de categorie (doar pentru categoriile care au articole) */
  const listF = P('noutati/index.html'), base = fs.readFileSync(listF, 'utf8');
  const chips = cur => { const ks = Object.keys(NV_CATS).filter(k => all.some(a => a.categorie===k)); if(!ks.length) return '';
    return `<a href="/noutati/"${cur ? '' : ' aria-current="page"'}>Toate</a>` + ks.map(k => `<a href="${catUrl(k)}"${cur===k ? ' aria-current="page"' : ''}>${esc(NV_CATS[k].nume)}</a>`).join(''); };
  const fill = (html, L, cur) => html
    .replace(/(<nav class="nv-chips" id="nvChips"[^>]*>)[\s\S]*?(<\/nav>)/, `$1${chips(cur)}$2`)
    .replace(/(<div class="grid" id="nvList">)[\s\S]*?(<\/div>\s*<\/div><\/section>)/, `$1${L.length ? L.map(a => card(a, covers[a.slug])).join('\n') : '<p class="muted">Primele articole apar în curând.</p>'}$2`);
  fs.writeFileSync(listF, fill(base, all, ''));
  const cats = Object.keys(NV_CATS).filter(k => all.some(a => a.categorie===k));
  for(const k of cats){
    const c = NV_CATS[k], url = SITE + catUrl(k), L = all.filter(a => a.categorie===k), t = `${c.nume} | Noutăți BOKAR România`;
    const og = covers[L[0].slug] ? SITE + covers[L[0].slug] : `${SITE}/img/int-colt.jpg`;
    let h = fill(base, L, k)
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(t)}</title>`)
      .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(c.desc)}`)
      .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
      .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(t)}`)
      .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(c.desc)}`)
      .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
      .replace(/(<meta property="og:image" content=")[^"]*/, `$1${esc(og)}`)
      .replace(/(<h1 id="nvH1"[^>]*>)[^<]*/, `$1${esc(c.nume)}`)
      .replace(/(<p class="muted" id="nvIntro"[^>]*>)[^<]*/, `$1${esc(c.desc)}`)
      .replace(/<body>/, `<body data-cat="${k}">`)
      .replace(/(<span class="eyebrow"[^>]*>)Noutăți BOKAR România(<\/span>)/, `$1<a href="/noutati/" style="color:inherit;text-decoration:none">Noutăți BOKAR România</a>$2`)
      .replace('</head>', ldJson({ '@context':'https://schema.org', '@type':'BreadcrumbList', itemListElement: [
        { '@type':'ListItem', position:1, name:'Acasă', item: SITE + '/' }, { '@type':'ListItem', position:2, name:'Noutăți', item: SITE + '/noutati/' },
        { '@type':'ListItem', position:3, name: c.nume, item: url } ] }) + '\n</head>');
    const dir = P('noutati', c.url); fs.mkdirSync(dir, { recursive:true }); fs.writeFileSync(path.join(dir, 'index.html'), h);
  }
  log('categorii cu articole:', cats.map(k => NV_CATS[k].nume).join(', ') || '—');

  /* sitemap */
  const smF = P('sitemap.xml'); let sm = fs.readFileSync(smF, 'utf8');
  sm = sm.replace(/\s*<!-- noutati:start -->[\s\S]*?<!-- noutati:end -->/, '');
  const last = all.length ? zi(all[0].data) : '';
  sm = sm.replace(/(<url><loc>https:\/\/bokar\.ro\/noutati\/<\/loc><lastmod>)[^<]*(<\/lastmod><\/url>)/, (m, x, y) => last ? x + last + y : m);
  const catLines = cats.map(k => `  <url><loc>${SITE}${catUrl(k)}</loc><lastmod>${zi(all.find(a => a.categorie===k).data)}</lastmod></url>`);
  const urls = catLines.concat(all.map(a => `  <url><loc>${SITE}/noutati/${a.slug}/</loc><lastmod>${zi(a.actualizat)||zi(a.data)}</lastmod>${covers[a.slug] ? `<image:image><image:loc>${SITE}${covers[a.slug]}</image:loc></image:image>` : ''}</url>`)).join('\n');
  sm = sm.replace('</urlset>', `  <!-- noutati:start -->\n${urls}\n  <!-- noutati:end -->\n</urlset>`);
  if(!/xmlns:image=/.test(sm)) sm = sm.replace(/<urlset([^>]*)>/, '<urlset$1 xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">');
  fs.writeFileSync(smF, sm);
  log('gata');
}
main().catch(e => { console.error('[noutati] eroare (publicarea continuă):', e); });
