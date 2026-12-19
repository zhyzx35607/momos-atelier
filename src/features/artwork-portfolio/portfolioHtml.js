function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

function workTitle(item) {
  return String(item?.title ?? '').trim() || '未命名作品'
}

function createArtworkCard(item) {
  const title = workTitle(item)
  if (typeof item?.svg !== 'string' || !item.svg.trim()) {
    throw new Error(`「${title}」缺少可用的 SVG，无法导出作品集。`)
  }

  const image = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(item.svg)}`
  const description = String(item.description ?? '')

  return `<article class="artwork-card">
      <img src="${image}" alt="${escapeHtml(title)}" loading="lazy">
      <div class="artwork-copy">
        <h2>${escapeHtml(title)}</h2>
        ${description ? `<p>${escapeHtml(description)}</p>` : ''}
      </div>
    </article>`
}

export function createArtworkPortfolioHtml(items, title = '我的作品集') {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('请先选择要导出的作品。')
  }

  const cards = Array.from(items, createArtworkCard).join('\n')

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #25211e; background: #f7f4ef; }
    * { box-sizing: border-box; }
    body { margin: 0; }
    main { width: min(1120px, 100% - 32px); margin: 0 auto; padding: 48px 0 64px; }
    h1 { margin: 0 0 32px; font-size: clamp(1.8rem, 4vw, 2.8rem); line-height: 1.15; overflow-wrap: anywhere; }
    .artwork-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 24px; }
    .artwork-card { overflow: hidden; border: 1px solid #e8e1d8; border-radius: 16px; background: #fff; box-shadow: 0 8px 24px rgb(49 38 25 / 6%); }
    .artwork-card img { display: block; width: 100%; height: auto; aspect-ratio: 4 / 3; object-fit: contain; background: #fbfaf8; }
    .artwork-copy { padding: 18px 20px 20px; }
    h2 { margin: 0; font-size: 1.15rem; line-height: 1.4; overflow-wrap: anywhere; }
    p { margin: 9px 0 0; color: #635d57; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
    @media (max-width: 520px) { main { width: min(100% - 24px, 420px); padding: 32px 0 44px; } .artwork-grid { gap: 16px; } }
  </style>
</head>
<body>
  <main>
    <h1>${escapeHtml(title)}</h1>
    <section class="artwork-grid" aria-label="作品集">
      ${cards}
    </section>
  </main>
</body>
</html>`
}
