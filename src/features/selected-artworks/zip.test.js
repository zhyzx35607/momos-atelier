import { describe, expect, it } from 'vitest'
import { createSelectedArtworkZip } from './zip.js'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'

async function readZipEntries(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const decoder = new TextDecoder()
  const entries = []
  let offset = 0

  while (view.getUint32(offset, true) === 0x04034b50) {
    const nameLength = view.getUint16(offset + 26, true)
    const contentLength = view.getUint32(offset + 18, true)
    const nameStart = offset + 30
    const contentStart = nameStart + nameLength
    entries.push({
      name: decoder.decode(bytes.slice(nameStart, contentStart)),
      content: decoder.decode(bytes.slice(contentStart, contentStart + contentLength)),
    })
    offset = contentStart + contentLength
  }

  return entries
}

describe('selected artwork original ZIP', () => {
  it('keeps the original SVG text and uses ordered, safe filenames', async () => {
    const firstSvg = '<svg xmlns="http://www.w3.org/2000/svg"><text>星光 &amp; 月色</text></svg>'
    const secondSvg = '<svg xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="8"/></svg>'
    const result = await createSelectedArtworkZip([
      { id: 'artwork-1', name: '月光/夜色', svg: firstSvg },
      { id: 'artwork-2', name: 'CON.svg', svg: secondSvg },
    ])

    expect(result.blob.type).toBe('application/zip')
    expect(result.files).toEqual([
      { id: 'artwork-1', name: '01-月光_夜色-原图.svg', size: new TextEncoder().encode(firstSvg).byteLength },
      { id: 'artwork-2', name: '02-CON-原图.svg', size: new TextEncoder().encode(secondSvg).byteLength },
    ])
    expect(await readZipEntries(result.blob)).toEqual([
      { name: '01-月光_夜色-原图.svg', content: firstSvg },
      { name: '02-CON-原图.svg', content: secondSvg },
    ])
  })

  it('keeps duplicate titles distinct and does not mutate the source artworks', async () => {
    const items = Object.freeze([
      Object.freeze({ id: 2, name: '星星.svg', svg: `\n${SVG}\n` }),
      Object.freeze({ id: 1, name: '星星.svg', svg: SVG }),
    ])
    const result = await createSelectedArtworkZip(items)

    expect(result.files.map(({ id, name }) => ({ id, name }))).toEqual([
      { id: '2', name: '01-星星-原图.svg' },
      { id: '1', name: '02-星星-原图.svg' },
    ])
    expect((await readZipEntries(result.blob))[0].content).toBe(`\n${SVG}\n`)
    expect(items[0]).toEqual({ id: 2, name: '星星.svg', svg: `\n${SVG}\n` })
  })

  it('removes unsafe filename characters, supplies empty titles, and bounds UTF-8 filenames', async () => {
    const result = await createSelectedArtworkZip([
      { id: 'unsafe', name: '../folder\\name:<final>"|?*\u0000', svg: SVG },
      { id: 'blank', name: ' .. ', svg: SVG },
      { id: 'long', name: '🌙'.repeat(200), svg: SVG },
    ])

    expect(result.files[0].name).not.toMatch(/[\\/:*?"<>|\u0000-\u001f\u007f]/)
    expect(result.files[1].name).toBe('02-未命名作品-原图.svg')
    expect(new TextEncoder().encode(result.files[2].name).byteLength).toBeLessThan(255)
    expect(await readZipEntries(result.blob)).toHaveLength(3)
  })

  it('pads sequence numbers consistently for larger selections', async () => {
    const items = Array.from({ length: 100 }, (_, index) => ({ id: index, name: '作品', svg: SVG }))
    const result = await createSelectedArtworkZip(items)

    expect(result.files[0].name).toBe('001-作品-原图.svg')
    expect(result.files[99].name).toBe('100-作品-原图.svg')
  })

  it.each([[], null, undefined, 'artwork'])('rejects empty or non-array selections: %j', async (items) => {
    await expect(createSelectedArtworkZip(items)).rejects.toThrow('请先选择要导出的作品。')
  })

  it.each([
    '',
    ' ',
    null,
    '<svg xmlns="http://www.w3.org/2000/svg"><g></svg>',
    '<html></html>',
    '<svg xmlns="https://example.com/not-svg"/>',
    `${SVG}${SVG}`,
    '<svg xmlns="http://www.w3.org/2000/svg"><text>&invalid;</text></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><parsererror xmlns="http://www.mozilla.org/newlayout/xml/parsererror.xml">Invalid document</parsererror></svg>',
  ])('rejects unreadable or malformed SVG text: %j', async (svg) => {
    await expect(createSelectedArtworkZip([{ id: 'bad', name: '坏图', svg }]))
      .rejects.toThrow('「坏图」不是有效的 SVG')
  })

  it('rejects invalid items rather than silently exporting a partial archive', async () => {
    await expect(createSelectedArtworkZip([{ id: 'good', name: '好图', svg: SVG }, null]))
      .rejects.toThrow('不是有效的 SVG')
    await expect(createSelectedArtworkZip(new Array(1))).rejects.toThrow('不是有效的 SVG')
  })
})
