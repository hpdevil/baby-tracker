#!/usr/bin/env node
/**
 * 粗检：<script setup> 里解构/声明的绑定，是否覆盖 <template> 用到的标识符。
 * 专门拦住「composable 拆分后漏解构」（如 StatsView 漏 theme）这类线上闪退。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const viewsDir = path.resolve(__dirname, '../src/views')

const BUILTINS = new Set([
  'true', 'false', 'null', 'undefined', 'NaN', 'Infinity',
  'this', '$event', 'Math', 'Date', 'Number', 'String', 'Object', 'Array',
  'JSON', 'console', 'window', 'document', 'parseInt', 'parseFloat', 'isNaN',
  'isFinite', 'encodeURIComponent', 'decodeURIComponent',
  'key', 'ref', 'class', 'style', 'id', 'type', 'name', 'value', 'disabled',
  'placeholder', 'title', 'src', 'alt', 'href', 'target', 'rel', 'role',
  'for', 'in', 'of', 'if', 'else', 'show', 'model', 'slot', 'once', 'native',
  'stop', 'prevent', 'capture', 'self', 'passive',
])

const HTML_TAGS = new Set([
  'div', 'span', 'p', 'a', 'button', 'input', 'form', 'label', 'ul', 'ol', 'li',
  'img', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article', 'header',
  'footer', 'nav', 'main', 'template', 'slot', 'component', 'transition',
  'keep-alive', 'teleport', 'svg', 'path', 'circle', 'rect', 'line', 'g',
])

function stripComments(src) {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function extractScriptTemplate(vue) {
  const scriptMatch = vue.match(/<script\s+setup[^>]*>([\s\S]*?)<\/script>/i)
  const templateMatch = vue.match(/<template[^>]*>([\s\S]*?)<\/template>/i)
  return {
    script: scriptMatch ? stripComments(scriptMatch[1]) : '',
    template: templateMatch ? stripComments(templateMatch[1]) : '',
  }
}

function collectScriptBindings(script) {
  const bindings = new Set()

  for (const m of script.matchAll(/import\s+(\w+)\s+from\s+['"][^'"]+['"]/g)) {
    bindings.add(m[1])
  }
  for (const m of script.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"][^'"]+['"]/g)) {
    for (const part of m[1].split(',')) {
      const raw = part.trim()
      if (!raw) continue
      const as = raw.match(/^(\w+)\s+as\s+(\w+)$/)
      bindings.add(as ? as[2] : raw.split(/\s+/)[0])
    }
  }

  for (const m of script.matchAll(/(?:^|\n)\s*(?:export\s+)?(?:const|let|var|function|async\s+function)\s+([A-Za-z_$][\w$]*)/g)) {
    bindings.add(m[1])
  }

  for (const m of script.matchAll(/const\s*\{([^}]+)\}\s*=/g)) {
    for (const part of m[1].split(',')) {
      const raw = part.trim()
      if (!raw) continue
      const renamed = raw.match(/^(\w+)\s*:\s*(\w+)$/)
      if (renamed) bindings.add(renamed[2])
      else {
        const rest = raw.match(/^\.\.\.(\w+)$/)
        bindings.add(rest ? rest[1] : raw.split(/\s*=/)[0].trim())
      }
    }
  }

  return bindings
}

function collectVForLocals(template) {
  const locals = new Set()
  const re = /v-for\s*=\s*["']([^"']+)["']/g
  let m
  while ((m = re.exec(template))) {
    const expr = m[1]
    const paren = expr.match(/^\(\s*([^)]+)\s*\)\s+in\s+/)
    const plain = expr.match(/^([A-Za-z_$][\w$]*)\s+in\s+/)
    const left = paren ? paren[1] : plain ? plain[1] : null
    if (!left) continue
    for (const part of left.split(',')) {
      const name = part.trim().replace(/^\.\.\./, '')
      if (/^[A-Za-z_$][\w$]*$/.test(name)) locals.add(name)
    }
  }
  return locals
}

const STYLE_KEYS = new Set([
  'width', 'height', 'maxHeight', 'minHeight', 'maxWidth', 'minWidth',
  'background', 'backgroundColor', 'color', 'opacity', 'display', 'position',
  'top', 'left', 'right', 'bottom', 'zIndex', 'margin', 'padding', 'border',
  'borderRadius', 'fontSize', 'fontWeight', 'lineHeight', 'textAlign',
  'overflow', 'transform', 'transition', 'flex', 'gap', 'grid',
])

function collectTemplateIds(template) {
  const ids = new Set()
  const addExpr = (expr) => {
    if (!expr) return
    let cleaned = expr
      .replace(/`(?:\\.|[^`\\])*`/g, ' ')
      .replace(/'(?:\\.|[^'\\])*'/g, ' ')
      .replace(/"(?:\\.|[^"\\])*"/g, ' ')
    // drop object literal keys: { width: x } / { amount: ml }
    cleaned = cleaned.replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1')
    for (const m of cleaned.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\b/g)) {
      const id = m[1]
      if (STYLE_KEYS.has(id)) continue
      ids.add(id)
    }
  }

  for (const m of template.matchAll(/\{\{([\s\S]*?)\}\}/g)) addExpr(m[1])
  for (const m of template.matchAll(/:[A-Za-z_][\w.-]*\s*=\s*(["'])([\s\S]*?)\1/g)) addExpr(m[2])
  for (const m of template.matchAll(/@[A-Za-z_][\w.-]*\s*=\s*(["'])([\s\S]*?)\1/g)) addExpr(m[2])
  for (const m of template.matchAll(/\b(?:v-if|v-else-if|v-show|v-model(?:\.[^=]+)?|v-for)\s*=\s*(["'])([\s\S]*?)\1/g)) {
    addExpr(m[2])
  }

  return ids
}

function isIgnoredId(id, locals) {
  if (BUILTINS.has(id) || locals.has(id)) return true
  if (HTML_TAGS.has(id.toLowerCase())) return true
  if (id.startsWith('van') || id.startsWith('Van')) return true
  if (/^[A-Z]/.test(id) && id.includes('-')) return true
  // CSS-ish / event fragments
  if (['px', 'py', 'mt', 'mb', 'gap', 'flex', 'min', 'max', 'w', 'h'].includes(id)) return true
  return false
}

export function checkVueSource(fileLabel, vueSource) {
  const { script, template } = extractScriptTemplate(vueSource)
  if (!script || !template) return []
  const bindings = collectScriptBindings(script)
  const locals = collectVForLocals(template)
  const used = collectTemplateIds(template)
  const missing = []
  for (const id of used) {
    if (isIgnoredId(id, locals)) continue
    // property access after known root still needs the root; leaf props like `.name` are ids too —
    // only flag if the id looks like a top-level binding candidate (not all-lowercase single letters from units)
    if (id.length === 1 && id === id.toLowerCase()) continue
    if (!bindings.has(id)) missing.push(id)
  }
  return [...new Set(missing)].sort().map((id) => `${fileLabel}: template uses "${id}" but script setup has no binding`)
}

function checkFile(filePath) {
  const vue = fs.readFileSync(filePath, 'utf8')
  return checkVueSource(path.relative(path.resolve(__dirname, '..'), filePath), vue)
}

function selfTest() {
  const bad = `
<script setup>
const { days } = useStatsPage()
</script>
<template>
  <div>{{ days }} {{ theme.isDark }}</div>
</template>`
  const errors = checkVueSource('self-test.vue', bad)
  if (!errors.some((e) => e.includes('"theme"'))) {
    throw new Error('self-test failed: expected missing theme')
  }
  const good = `
<script setup>
const { days, theme } = useStatsPage()
</script>
<template>
  <div>{{ days }} {{ theme.isDark }}</div>
</template>`
  const ok = checkVueSource('self-test-ok.vue', good)
  if (ok.length) throw new Error(`self-test failed: unexpected ${ok.join('; ')}`)
}

function main() {
  selfTest()
  const files = fs.readdirSync(viewsDir).filter((f) => f.endsWith('.vue'))
  const all = []
  for (const f of files) {
    all.push(...checkFile(path.join(viewsDir, f)))
  }
  if (all.length) {
    console.error('verify-vue-bindings: FAILED\n' + all.join('\n'))
    process.exit(1)
  }
  console.log(`verify-vue-bindings: ok (${files.length} views)`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
