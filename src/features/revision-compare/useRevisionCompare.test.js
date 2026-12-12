import { effectScope, nextTick, reactive } from 'vue'
import { describe, expect, it, onTestFinished } from 'vitest'
import { useRevisionCompare } from './useRevisionCompare.js'

describe('作品版本对比状态', () => {
  it('刷新版本列表时保留用户选择、显示模式和视图', async () => {
    const props = reactive({
      versions: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
      initialBeforeId: 'a',
      initialAfterId: 'b',
    })
    let resetCount = 0
    const scope = effectScope()
    onTestFinished(() => scope.stop())
    const compare = scope.run(() => useRevisionCompare(props, () => { resetCount += 1 }))
    expect([compare.beforeId.value, compare.afterId.value]).toEqual(['a', 'b'])

    compare.chooseBefore({ target: { value: 'c' } })
    compare.chooseAfter({ target: { value: 'd' } })
    compare.recordImageSize('c', { width: 800, height: 600 })
    compare.recordImageSize('d', { width: 800, height: 600 })
    expect(compare.mode.value).toBe('slider')
    compare.chooseMode('side-by-side')
    const resetCountBeforeRefresh = resetCount

    props.versions = props.versions.map((version) => ({ ...version, label: '已保存校稿' }))
    await nextTick()

    expect([compare.beforeId.value, compare.afterId.value]).toEqual(['c', 'd'])
    expect(compare.beforeVersion.value).toBe(props.versions[2])
    expect(compare.afterVersion.value).toBe(props.versions[3])
    expect(compare.mode.value).toBe('side-by-side')
    expect(resetCount).toBe(resetCountBeforeRefresh)
  })

  it('所选版本失效时回退，并响应明确指定的新版本组合', async () => {
    const props = reactive({
      versions: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
      initialBeforeId: 'a',
      initialAfterId: 'b',
    })
    const scope = effectScope()
    onTestFinished(() => scope.stop())
    const compare = scope.run(() => useRevisionCompare(props, () => {}))
    compare.chooseBefore({ target: { value: 'c' } })
    compare.chooseAfter({ target: { value: 'd' } })

    props.versions = props.versions.filter((version) => version.id !== 'c')
    await nextTick()
    expect([compare.beforeId.value, compare.afterId.value]).toEqual(['a', 'd'])

    props.initialBeforeId = 'b'
    props.initialAfterId = 'a'
    await nextTick()
    expect([compare.beforeId.value, compare.afterId.value]).toEqual(['b', 'a'])

    props.versions = [{ id: 'b' }]
    await nextTick()
    expect([compare.beforeId.value, compare.afterId.value]).toEqual(['', ''])
    expect(compare.beforeVersion.value).toBeNull()
    expect(compare.afterVersion.value).toBeNull()
  })
})
