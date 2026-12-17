import { createLowlight } from 'lowlight'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import python from 'highlight.js/lib/languages/python'
import go from 'highlight.js/lib/languages/go'
import rust from 'highlight.js/lib/languages/rust'
import bash from 'highlight.js/lib/languages/bash'
import json from 'highlight.js/lib/languages/json'
import yaml from 'highlight.js/lib/languages/yaml'
import css from 'highlight.js/lib/languages/css'
import xml from 'highlight.js/lib/languages/xml'
import sql from 'highlight.js/lib/languages/sql'
import markdown from 'highlight.js/lib/languages/markdown'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import java from 'highlight.js/lib/languages/java'
import diff from 'highlight.js/lib/languages/diff'

export const lowlight = createLowlight({
  javascript, typescript, python, go, rust, bash, json, yaml,
  css, xml, sql, markdown, c, cpp, java, diff,
})

lowlight.registerAlias({
  javascript: ['js'],
  typescript: ['ts'],
  bash: ['sh', 'shell'],
  xml: ['html'],
  python: ['py'],
  yaml: ['yml'],
  markdown: ['md'],
  go: ['golang'],
  rust: ['rs'],
})
