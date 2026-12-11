import { beforeEach, describe, expect, it } from 'vitest'
import { addProjectFiles, DELIVERIES_KEY, getDelivery, getProjectFiles, saveDelivery } from './store.js'

const image = (id) => ({
  id,
  name: `${id}.svg`,
  type: 'image/svg+xml',
  dataUrl: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg"><title>${id}</title></svg>`)}`,
})

describe('客户交付画廊持久化', () => {
  beforeEach(() => localStorage.clear())

  it('刷新后只保留所选作品的展示顺序、文件和客户交付信息', () => {
    const files = [image('final-a'), image('final-b'), image('unselected')]
    addProjectFiles('commission-a', files)
    saveDelivery({
      projectId: 'commission-a',
      title: '月光工作室成品',
      clientName: '小满',
      deliveryDate: '2026-12-11',
      quoteInfo: '已确认报价：人民币 1,200 元',
      note: '感谢委托，请保留作者署名。',
      published: true,
      readOnly: true,
      deliverables: [
        { ...files[1], title: '夜色版本', note: '可用于个人头像。', isFinal: true },
        { ...files[0], title: '晨光版本' },
      ],
    })

    const restored = getDelivery('commission-a')
    expect(restored).toMatchObject({
      title: '月光工作室成品',
      clientName: '小满',
      deliveryDate: '2026-12-11',
      quoteInfo: '已确认报价：人民币 1,200 元',
      note: '感谢委托，请保留作者署名。',
      published: true,
      readOnly: true,
    })
    expect(restored.deliverables.map(({ id }) => id)).toEqual(['final-b', 'final-a'])
    expect(restored.deliverables[0]).toMatchObject({
      dataUrl: files[1].dataUrl,
      title: '夜色版本',
      note: '可用于个人头像。',
      isFinal: true,
    })
    expect(getProjectFiles('commission-a')).toHaveLength(3)
    expect(getDelivery('another-commission')).toBeNull()
  })

  it('旧画廊缺少新增信息时仍能打开，并保持空作品集可识别', () => {
    localStorage.setItem(DELIVERIES_KEY, JSON.stringify({
      'empty-commission': { projectId: 'empty-commission', title: '待交付', deliverables: [] },
    }))

    expect(getDelivery('empty-commission')).toMatchObject({
      title: '待交付', clientName: '', deliveryDate: '', quoteInfo: '', published: false, readOnly: false, deliverables: [],
    })
    expect(getProjectFiles('empty-commission')).toEqual([])
  })
})
