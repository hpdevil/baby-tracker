#!/usr/bin/env node
const major = parseInt(process.versions.node.split('.')[0], 10)
if (major < 22) {
  console.error(`\n❌ 需要 Node.js >= 22，当前: ${process.version}`)
  console.error('   请先执行: nvm use 22')
  console.error('   然后重新: npm run dev\n')
  process.exit(1)
}
