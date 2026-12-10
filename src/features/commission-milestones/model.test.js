import { describe, expect, it } from 'vitest'
import { createProjectStage, normalizeProjectStages } from './model.js'

describe('委托项目阶段', () => {
  it('规范阶段字段并保留自定义排序', () => {
    expect(normalizeProjectStages([
      { id: '  draft  ', name: ' 草稿 ', date: ' 2027-01-02 ', description: ' 供客户确认 ', status: 'complete' },
      { name: '交付', status: 'unknown' },
    ])).toEqual([
      { id: 'draft', name: '草稿', date: '2027-01-02', description: '供客户确认', status: 'complete' },
      { id: 'stage-2', name: '交付', date: '', description: '', status: 'pending' },
    ])
    expect(normalizeProjectStages(null)).toEqual([])
  })

  it('为新阶段生成独立 ID 并规范用户输入', () => {
    const first = createProjectStage({ name: ' 初稿 ', date: ' 2027-02-01 ', description: ' 待审核 ' })
    const second = createProjectStage()

    expect(first).toMatchObject({ name: '初稿', date: '2027-02-01', description: '待审核', status: 'pending' })
    expect(first.id).toBeTruthy()
    expect(second.id).toBeTruthy()
    expect(second.id).not.toBe(first.id)
  })
})
