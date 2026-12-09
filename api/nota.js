// Función de Vercel: arma la página de cada noticia con su título, descripción e imagen
// para las vistas previas (WhatsApp, Facebook, Telegram, X) y para Google. También genera el sitemap.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plain = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const mdText = (s) => String(s || '').replace(/\[\[youtube:.*?\]\]/gi, '').replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1').replace(/^#{1,3} /gm, '').replace(/^(> ?|- )/gm, '').replace(/\*\*?([^*]+)\*\*?/g, '$1');

module.exports = async (req, res) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  const base = `${proto}://${host}`;
  try {
    const raw = await fetch(`${base}/data/noticias.json?t=${Date.now()}`).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const list = (Array.isArray(raw) ? raw : raw.articles || []).filter((a) => a && a.id && !(new Date(a.date) > Date.now())); // las notas programadas no se muestran hasta su hora

    if (req.query.sitemap) {
      const urls = list.map((a) => {
        const d = new Date(a.date);
        return `<url><loc>${base}/nota/${encodeURIComponent(a.id)}</loc>${isNaN(d) ? '' : `<lastmod>${d.toISOString()}</lastmod>`}</url>`;
      });
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
      return res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${base}/</loc></url>${urls.join('')}</urlset>`);
    }

    let html = await fetch(`${base}/index.html`).then((r) => r.text());
    html = html.replace('<head>', '<head><base href="/">'); // para que data/ e img/ se encuentren desde /nota/...
    const a = list.find((x) => String(x.id) === String(req.query.id));
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (!a) return res.status(404).send(html);

    const url = `${base}/nota/${encodeURIComponent(a.id)}`;
    const title = `${plain(a.title)} · Página 19`;
    const desc = plain(a.summary || mdText(a.body)).slice(0, 200);
    const p = String(a.image || '');
    const img = /^https?:\/\//.test(p) ? p : p && !p.startsWith('data:') ? `${base}/${p.replace(/^\//, '')}` : `${base}/og.png`;
    const d = new Date(a.date);
    const iso = isNaN(d) ? '' : d.toISOString();
    const ld = {
      '@context': 'https://schema.org', '@type': 'NewsArticle', headline: plain(a.title).slice(0, 110), description: desc,
      image: [img], mainEntityOfPage: url, articleSection: a.category || 'General',
      author: [a.author ? { '@type': 'Person', name: a.author } : { '@type': 'Organization', name: 'Página 19' }],
      publisher: { '@type': 'Organization', name: 'Página 19', logo: { '@type': 'ImageObject', url: `${base}/icon-512.png` } }
    };
    if (iso) { ld.datePublished = iso; ld.dateModified = iso; }
    const m = (k, v, n = 'property') => `<meta ${n}="${k}" content="${esc(v)}">`;
    const block = `<!--SEO--><title>${esc(title)}</title>${m('description', desc, 'name')}<link rel="canonical" href="${esc(url)}">` +
      m('og:type', 'article') + m('og:site_name', 'Página 19') + m('og:locale', 'es_AR') + m('og:title', title) + m('og:description', desc) + m('og:url', url) + m('og:image', img) +
      (iso ? m('article:published_time', iso) : '') + m('article:section', a.category || 'General') +
      m('twitter:card', 'summary_large_image', 'name') + m('twitter:title', title, 'name') + m('twitter:description', desc, 'name') + m('twitter:image', img, 'name') +
      `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script><!--/SEO-->`;
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=600');
    return res.status(200).send(html.replace(/<!--SEO-->[\s\S]*?<!--\/SEO-->/, () => block));
  } catch (e) {
    return res.status(500).send('No se pudo cargar la noticia');
  }
};
