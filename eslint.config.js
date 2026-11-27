import pluginVue from 'eslint-plugin-vue'

export default [
  {
    ignores: ['dist', 'node_modules'],
  },
  ...pluginVue.configs['flat/recommended'],
  {
    rules: {
      // 数据来自本地文件、已做转义，允许 v-html
      'vue/no-v-html': 'off',
      // 关闭与项目既有紧凑模板风格冲突的纯格式化规则
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-closing-bracket-spacing': 'off',
      'vue/first-attribute-linebreak': 'off',
      'vue/attributes-order': 'off',
      // 项目风格：普通 HTML 元素不强制自闭合，组件/SVG 自闭合
      'vue/html-self-closing': ['warn', {
        html: { normal: 'never', void: 'always', component: 'always' },
        svg: 'always',
        math: 'always',
      }],
    },
  },
]
