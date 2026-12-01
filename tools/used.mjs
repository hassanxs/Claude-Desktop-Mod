// Every setting must be read somewhere other than where it is defined.
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
const dir = process.argv[2]
const s = await import(pathToFileURL(`${dir}/settings.ts`).href)
const bar = fs.readFileSync(`${dir}/register.tsx`, 'utf8')
const settle = fs.readFileSync(`${dir}/settings.ts`, 'utf8').split('export const settle')[1]
const isUsed = key =>
  bar.includes(`set.${key}`) || bar.includes(`'${key}'`) || settle.includes(`all.${key}`)
const keys = [...s.TOGGLES, ...s.NUMBERS, ...s.CHOICES, ...s.TEXTS].map(one => one.key)
const unused = keys.filter(key => !isUsed(key))
console.log(`checked ${keys.length} settings; a made-up one reads as used: ${isUsed('show_nothing')}`)
console.log('unused:', unused.length === 0 ? 'none' : unused.join(', '))
console.log('duplicate names:', keys.length - new Set(keys).size)
