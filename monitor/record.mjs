import { readFile, writeFile } from 'node:fs/promises'
import { probe } from './probe.mjs'
import { valid, append } from '../public/model.mjs'
const path = process.argv[2]
const previous = JSON.parse(await readFile(path, 'utf8'))
if (previous.length !== 0 && !valid(previous)) throw Error('Invalid history')
const states = await probe(process.env)
const checks = append(previous, [Math.floor(Date.now() / 1000), states])
if (!valid(checks)) throw Error('Invalid observation')
await writeFile(path, JSON.stringify(checks).replaceAll('],[', '],\n[') + '\n')
console.log(
  'Website · WayV ID · Early Access · Developers · Compatibility',
  states,
)
