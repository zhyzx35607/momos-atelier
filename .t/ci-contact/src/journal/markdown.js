// Escape all source text; generated tags and attributes are the only HTML emitted.
export function escapeHtml(text) {
  return text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
}
function inline(source) {
  const tokens = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^\s)]+)\)/g
  let html = ''
  let cursor = 0
  for (const m of source.matchAll(tokens)) {
    html += escapeHtml(source.slice(cursor, m.index))
    if (m[1]) html += '<code>' + escapeHtml(m[1]) + '</code>'
    else if (m[2]) html += '<strong>' + escapeHtml(m[2]) + '</strong>'
    else if (m[3]) html += '<em>' + escapeHtml(m[3]) + '</em>'
    else if (/^https?:\/\//i.test(m[5])) html += '<a href="' + escapeHtml(m[5]) + '" rel="noopener noreferrer">' + escapeHtml(m[4]) + '</a>'
    else html += escapeHtml(m[0])
    cursor = m.index + m[0].length
  }
  return html + escapeHtml(source.slice(cursor))
}
export function renderMarkdown(source) {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const html = []
  let block = []
  let kind = ''
  const flush = () => {
    if (!kind) return
    if (kind === 'code') html.push('<pre><code>' + escapeHtml(block.join('\n')) + '</code></pre>')
    else if (kind === 'p' || kind === 'blockquote') html.push('<' + kind + '>' + block.map(inline).join('<br>') + '</' + kind + '>')
    else html.push('<' + kind + '>' + block.map(line => '<li>' + inline(line) + '</li>').join('') + '</' + kind + '>')
    kind = ''
    block = []
  }
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (kind === 'code') flush()
      else { flush(); kind = 'code' }
      continue
    }
    if (kind === 'code') { block.push(line); continue }
    if (!line.trim()) { flush(); continue }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line)
    if (heading) {
      flush()
      const h = 'h' + heading[1].length
      html.push('<' + h + '>' + inline(heading[2]) + '</' + h + '>')
      continue
    }
    if (/^\s*(?:-{3,}|\*{3,})\s*$/.test(line)) { flush(); html.push('<hr>'); continue }
    const unordered = /^\s*[-*+]\s+(.+)$/.exec(line)
    const ordered = /^\s*\d+[.)]\s+(.+)$/.exec(line)
    const quote = /^>\s?(.*)$/.exec(line)
    const next = unordered ? 'ul' : ordered ? 'ol' : quote ? 'blockquote' : 'p'
    if (kind !== next) flush()
    kind = next
    block.push((unordered || ordered || quote)?.[1] ?? line)
  }
  flush()
  return html.join('\n')
}
