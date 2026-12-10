import { describe, expect, it } from 'vitest'
import { createProjectStage, moveProjectStage, normalizeProjectStages } from './model.js'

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

  it('修复重复阶段 ID，保证重排后仍能稳定区分阶段', () => {
    const stages = normalizeProjectStages([
      { id: 'draft', name: '草稿' },
      { id: 'draft', name: '审核' },
    ])

    expect(stages.map(({ name }) => name)).toEqual(['草稿', '审核'])
    expect(new Set(stages.map(({ id }) => id)).size).toBe(2)
    expect(stages[0].id).toBe('draft')
  })

  it('为新阶段生成独立 ID 并规范用户输入', () => {
    const first = createProjectStage({ name: ' 初稿 ', date: ' 2027-02-01 ', description: ' 待审核 ' })
    const second = createProjectStage()

    expect(first).toMatchObject({ name: '初稿', date: '2027-02-01', description: '待审核', status: 'pending' })
    expect(first.id).toBeTruthy()
    expect(second.id).toBeTruthy()
    expect(second.id).not.toBe(first.id)
  })

  it('按目标位置重排阶段，不修改原数组或阶段数据', () => {
    const original = [{ id: 'draft', name: '草稿' }, { id: 'review', name: '审核' }, { id: 'delivery', name: '交付' }]
    const reordered = moveProjectStage(original, 2, 0)

    expect(reordered.map(({ id }) => id)).toEqual(['delivery', 'draft', 'review'])
    expect(original.map(({ id }) => id)).toEqual(['draft', 'review', 'delivery'])
    expect(reordered[0]).toBe(original[2])
    expect(moveProjectStage(original, -1, 0)).toEqual(original)
    expect(moveProjectStage(original, 0, 3)).toEqual(original)
  })
})
