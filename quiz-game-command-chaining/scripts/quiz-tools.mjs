// 문제 은행(public/questions.json) 점검 도구. .claude/commands/quiz-*.md 커스텀 명령어가 호출한다.
// 숫자는 이 스크립트가 계산하고, Claude는 결과를 해석·보고만 한다 (할루시네이션 방지).
//
//   node scripts/quiz-tools.mjs check            형식·중복·편향 점검 (오류가 있으면 종료 코드 1)
//   node scripts/quiz-tools.mjs stats            카테고리·난이도·정답 위치 분포
//   node scripts/quiz-tools.mjs similar "<문제>" ["<정답>"]  비슷한 기존 문제 찾기 (추가 전 중복 체크)
//   node scripts/quiz-tools.mjs backup [라벨]    backups/에 현재 문제 파일 복사
//   node scripts/quiz-tools.mjs restore <파일>   백업으로 되돌리기
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const QUESTIONS = join(ROOT, 'public', 'questions.json')
const BACKUPS = join(ROOT, 'backups')

const CATEGORIES = ['한국사', '과학', '지리', '일반상식']
const PER_CATEGORY = 10
const DIFFICULTY = { 1: '쉬움', 2: '보통', 3: '어려움', none: '미지정' }
const SIMILAR_THRESHOLD = 0.7

function load() {
  return JSON.parse(readFileSync(QUESTIONS, 'utf8'))
}

/** 띄어쓰기·문장부호를 빼고 비교한다. */
function normalize(text) {
  return String(text).replace(/[\s?？!.,·'"「」『』()]/g, '').toLowerCase()
}

/** 글자 2개씩 묶은 조각(바이그램)이 짧은 쪽 문장에서 얼마나 겹치는지 (겹침 계수, 0~1). */
function similarity(a, b) {
  const grams = (s) => {
    const n = normalize(s)
    const set = new Set()
    for (let i = 0; i < n.length - 1; i++) set.add(n.slice(i, i + 2))
    return set
  }
  const x = grams(a)
  const y = grams(b)
  if (x.size === 0 || y.size === 0) return 0
  let common = 0
  for (const g of x) if (y.has(g)) common++
  return common / Math.min(x.size, y.size)
}

function pct(n, total) {
  return total === 0 ? '0%' : `${Math.round((n / total) * 100)}%`
}

function check() {
  const qs = load()
  const errors = []
  const warnings = []

  if (!Array.isArray(qs)) {
    console.log('오류: 문제 파일이 배열이 아닙니다.')
    process.exit(1)
  }

  const ids = new Map()
  const contents = new Map()
  for (const [i, q] of qs.entries()) {
    const at = `#${i} (id ${q?.id})`
    if (!Number.isInteger(q.id) || q.id < 1) errors.push(`${at}: id는 1 이상의 정수여야 합니다.`)
    if (ids.has(q.id)) errors.push(`${at}: id ${q.id}가 #${ids.get(q.id)}와 겹칩니다.`)
    ids.set(q.id, i)
    if (!CATEGORIES.includes(q.category)) errors.push(`${at}: 알 수 없는 카테고리 ${q.category}`)
    if (typeof q.content !== 'string' || !q.content.trim()) errors.push(`${at}: 문제 본문이 비었습니다.`)
    if (!Array.isArray(q.options) || q.options.length !== 4) {
      errors.push(`${at}: 보기는 4개여야 합니다.`)
    } else {
      if (q.options.some((o) => typeof o !== 'string' || !o.trim())) errors.push(`${at}: 빈 보기가 있습니다.`)
      if (new Set(q.options.map(normalize)).size !== 4) errors.push(`${at}: 같은 보기가 두 번 나옵니다.`)
    }
    if (![1, 2, 3, 4].includes(q.answer)) errors.push(`${at}: answer는 1~4여야 합니다.`)
    if (typeof q.explanation !== 'string' || !q.explanation.trim()) errors.push(`${at}: 해설이 비었습니다.`)
    if (q.difficulty !== undefined && ![1, 2, 3].includes(q.difficulty)) errors.push(`${at}: difficulty는 1~3이어야 합니다.`)

    const key = normalize(q.content)
    if (contents.has(key)) errors.push(`${at}: 문제 본문이 id ${contents.get(key)}와 같습니다.`)
    contents.set(key, q.id)

    // 해설에 정답 보기가 안 나오면 정답 번호가 잘못 들어갔을 수 있다 (경고만).
    const correct = Array.isArray(q.options) ? q.options[q.answer - 1] : undefined
    if (typeof correct === 'string' && typeof q.explanation === 'string') {
      // "왓슨과 크릭"처럼 여러 이름이 묶인 보기는 하나라도 해설에 나오면 통과.
      const parts = correct
        .split(/\s*(?:과|와|및|,|·)\s+|\s+(?:과|와)\s*/)
        .map((p) => normalize(p).replace(/(개|명|줄|년|도|°)$/, ''))
        .filter(Boolean)
      const explanation = normalize(q.explanation)
      if (parts.length > 0 && !parts.some((p) => explanation.includes(p))) {
        warnings.push(`id ${q.id}: 해설에 정답 보기 "${correct}"가 나오지 않습니다. 정답 번호를 확인하세요.`)
      }
    }
  }

  for (const c of CATEGORIES) {
    const n = qs.filter((q) => q.category === c).length
    if (n < PER_CATEGORY) errors.push(`${c}: ${n}문제 (최소 ${PER_CATEGORY}문제 필요)`)
  }

  // 같은 것을 묻는 문제: 정답이 같고 본문도 비슷하다. ("가장 높은 산"이어도 세계/남한처럼 정답이 다르면 별개 문제)
  const answerOf = (q) => normalize(Array.isArray(q.options) ? (q.options[q.answer - 1] ?? '') : '')
  for (let i = 0; i < qs.length; i++) {
    for (let j = i + 1; j < qs.length; j++) {
      if (normalize(qs[i].content) === normalize(qs[j].content) || answerOf(qs[i]) !== answerOf(qs[j])) continue
      const s = similarity(qs[i].content, qs[j].content)
      if (s >= SIMILAR_THRESHOLD) {
        warnings.push(`id ${qs[i].id} ↔ id ${qs[j].id}: 정답이 같고 본문이 비슷합니다 (유사도 ${s.toFixed(2)}). 중복인지 확인하세요.`)
      }
    }
  }

  const answerCount = [1, 2, 3, 4].map((n) => qs.filter((q) => q.answer === n).length)
  const max = Math.max(...answerCount)
  const min = Math.min(...answerCount)
  if (max - min > Math.max(2, qs.length * 0.1)) {
    warnings.push(`정답 번호 분포가 치우쳤습니다: ${answerCount.map((n, i) => `${i + 1}번 ${n}`).join(', ')}`)
  }

  console.log(`문제 ${qs.length}개 점검`)
  console.log(`오류 ${errors.length}건, 경고 ${warnings.length}건`)
  for (const e of errors) console.log(`  [오류] ${e}`)
  for (const w of warnings) console.log(`  [경고] ${w}`)
  if (errors.length > 0) process.exit(1)
}

function stats() {
  const qs = load()
  console.log(`전체 문제: ${qs.length}개 (다음 id: ${Math.max(0, ...qs.map((q) => q.id)) + 1})`)
  console.log('')
  console.log('카테고리별 (쉬움/보통/어려움/미지정)')
  for (const c of CATEGORIES) {
    const inCat = qs.filter((q) => q.category === c)
    const by = (d) => inCat.filter((q) => (q.difficulty ?? 'none') === d).length
    const short = inCat.length < PER_CATEGORY ? `  ← ${PER_CATEGORY - inCat.length}문제 부족` : ''
    console.log(`  ${c}: ${inCat.length}개 = ${by(1)}/${by(2)}/${by(3)}/${by('none')}${short}`)
  }
  console.log('')
  console.log('난이도 분포')
  for (const d of [1, 2, 3, 'none']) {
    const n = qs.filter((q) => (q.difficulty ?? 'none') === d).length
    console.log(`  ${DIFFICULTY[d]}: ${n}개 (${pct(n, qs.length)})`)
  }
  console.log('')
  console.log('정답 번호 분포 (원본 기준. 게임에서는 보기 순서를 섞어 보여 준다)')
  for (const n of [1, 2, 3, 4]) {
    const k = qs.filter((q) => q.answer === n).length
    console.log(`  ${n}번: ${k}개 (${pct(k, qs.length)})`)
  }
  // 보기 편향: 정답이 유독 가장 긴 보기면 길이만 보고 찍어도 맞힌다.
  const longest = qs.filter((q) => {
    const lens = q.options.map((o) => o.length)
    const top = Math.max(...lens)
    return lens[q.answer - 1] === top && lens.filter((l) => l === top).length === 1
  }).length
  console.log('')
  console.log(`보기 편향: 정답이 혼자 가장 긴 보기인 문제 ${longest}개 (${pct(longest, qs.length)}, 25% 안팎이면 정상)`)
  const avg = (xs) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '0')
  console.log(`평균 길이: 문제 ${avg(qs.map((q) => q.content.length))}자, 해설 ${avg(qs.map((q) => q.explanation.length))}자`)
}

function similar(text, answer) {
  if (!text) {
    console.log('사용법: node scripts/quiz-tools.mjs similar "<문제 본문>" ["<정답>"]')
    process.exit(2)
  }
  // 글자 비교는 후보를 좁히는 용도다. 같은 것을 묻는지는 사람이(Claude가) 후보를 읽고 판단한다.
  const hits = load()
    .map((q) => ({ q, s: normalize(q.content) === normalize(text) ? 1 : similarity(q.content, text) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 5)
  console.log('가장 비슷한 기존 문제 5개 (같은 것을 묻는지 직접 판단하세요)')
  for (const { q, s } of hits) {
    console.log(`  유사도 ${s.toFixed(2)} | id ${q.id} [${q.category}] ${q.content} → ${q.options[q.answer - 1]}`)
  }
  const sameAnswer = answer ? hits.filter(({ q }) => normalize(q.options[q.answer - 1]) === normalize(answer)) : []
  const duplicate = hits.find(({ s }) => s === 1) ?? sameAnswer.find(({ s }) => s >= SIMILAR_THRESHOLD)
  if (duplicate) {
    console.log(`중복: id ${duplicate.q.id}와 같은 문제로 보입니다.`)
    process.exit(1)
  }
  console.log('확실한 중복 없음')
}

function stamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function backup(label) {
  mkdirSync(BACKUPS, { recursive: true })
  const name = `questions-${stamp()}${label ? `-${label.replace(/[^\w-]/g, '')}` : ''}.json`
  copyFileSync(QUESTIONS, join(BACKUPS, name))
  console.log(`백업: backups/${name} (${load().length}문제)`)
}

function restore(file) {
  const path = file && (existsSync(file) ? file : join(BACKUPS, basename(file)))
  if (!path || !existsSync(path)) {
    console.log(`백업 파일을 찾지 못했습니다: ${file ?? '(없음)'}`)
    process.exit(2)
  }
  JSON.parse(readFileSync(path, 'utf8'))
  copyFileSync(path, QUESTIONS)
  console.log(`복원: ${basename(path)} → public/questions.json`)
}

const [command, arg, arg2] = process.argv.slice(2)
const commands = { check, stats, similar: () => similar(arg, arg2), backup: () => backup(arg), restore: () => restore(arg) }
if (!commands[command]) {
  console.log('사용법: node scripts/quiz-tools.mjs <check|stats|similar|backup|restore>')
  process.exit(2)
}
commands[command]()
