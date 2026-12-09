// 선생님 모드 도구. .claude/commands/teacher-*.md, grade-analyzer.md, create-report.md가 호출한다.
// 학생 기록은 앱의 GameRecord와 같은 모양이고, 순위 규칙은 앱의 src/game/ranking.ts를 그대로 쓴다.
//
//   node scripts/teacher.mjs generate [학생 수] [시드]    가상 학생 데이터 만들기 → teacher/student_data.json
//   node scripts/teacher.mjs analyze                    반별·카테고리별 성적 분석
//   node scripts/teacher.mjs compare [학생ID 학생ID]     반끼리 비교, 또는 두 학생 비교
//   node scripts/teacher.mjs leaderboard [카테고리]       게임 점수 순위 (앱 랭킹 규칙)
//   node scripts/teacher.mjs report --grading <absolute|relative> [--cut A:90,B:80,C:70]
//                                                       종합 보고서 HTML → teacher/teacher_report_<날짜>.html
//   node scripts/teacher.mjs export [보고서 HTML]          보고서를 CSV로 → teacher/report_detailed_<날짜>.csv, report_summary_<날짜>.csv
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { topRanking, topRankingByCategory } from '../src/game/ranking.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DIR = join(ROOT, 'teacher')
const DATA = join(DIR, 'student_data.json')

const CATEGORIES = ['한국사', '과학', '지리', '일반상식']
const PER_CATEGORY = 10
const TOTAL = CATEGORIES.length * PER_CATEGORY

// ---------- 공통 ----------

function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const round1 = (n) => Math.round(n * 10) / 10
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
const today = () => {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function loadData() {
  if (!existsSync(DATA)) {
    console.log('teacher/student_data.json이 없습니다. 먼저 `node scripts/teacher.mjs generate`를 실행하세요.')
    process.exit(1)
  }
  const data = JSON.parse(readFileSync(DATA, 'utf8'))
  if (!Array.isArray(data.students) || data.students.length === 0) {
    console.log('student_data.json에 학생이 없습니다.')
    process.exit(1)
  }
  return data
}

/** 학생 한 명의 요약. 평균 점수는 정답률을 100점 만점으로 바꾼 값이다. */
function summarize(student) {
  const rs = student.records
  const avgScore = round1(mean(rs.map((r) => (r.correctCount / TOTAL) * 100)))
  const category = Object.fromEntries(
    CATEGORIES.map((c) => [c, round1(mean(rs.map((r) => (r.categoryCorrect[c] / PER_CATEGORY) * 100)))]),
  )
  const weakest = CATEGORIES.reduce((a, b) => (category[b] < category[a] ? b : a))
  const strongest = CATEGORIES.reduce((a, b) => (category[b] > category[a] ? b : a))
  const first = rs.slice(0, Math.ceil(rs.length / 2))
  const last = rs.slice(Math.floor(rs.length / 2))
  const trend = round1(mean(last.map((r) => (r.correctCount / TOTAL) * 100)) - mean(first.map((r) => (r.correctCount / TOTAL) * 100)))
  return {
    id: student.id,
    name: student.name,
    class: student.class,
    plays: rs.length,
    avgScore,
    avgGameScore: Math.round(mean(rs.map((r) => r.score))),
    bestGameScore: Math.max(...rs.map((r) => r.score)),
    category,
    weakest,
    strongest,
    trend,
  }
}

function summaries(data) {
  return data.students.map(summarize).sort((a, b) => b.avgScore - a.avgScore || a.id.localeCompare(b.id))
}

// ---------- 등급 ----------

/** absolute: 평균 점수 기준선 (예: A:90,B:80,C:70 → 나머지 D). relative: 상위 비율 (예: A:20,B:40,C:70 → 나머지 D). */
function grader(mode, cut, list) {
  if (mode === 'absolute') {
    const lines = parseCut(cut ?? 'A:90,B:80,C:70')
    return (s) => lines.find(([, min]) => s.avgScore >= min)?.[0] ?? 'D'
  }
  if (mode === 'relative') {
    const lines = parseCut(cut ?? 'A:20,B:40,C:70')
    // 동점자는 같은 등급: 석차 = 1 + 나보다 평균이 높은 학생 수
    return (s) => {
      const rank = 1 + list.filter((o) => o.avgScore > s.avgScore).length
      const top = (rank / list.length) * 100
      return lines.find(([, pct]) => top <= pct)?.[0] ?? 'D'
    }
  }
  console.log('--grading은 absolute 또는 relative여야 합니다.')
  process.exit(2)
}

function parseCut(text) {
  return text.split(',').map((part) => {
    const [grade, value] = part.split(':')
    return [grade.trim(), Number(value)]
  })
}

function gradeRule(mode, cut) {
  return mode === 'absolute'
    ? `절대평가 (평균 점수 ${parseCut(cut ?? 'A:90,B:80,C:70').map(([g, v]) => `${g} ${v}점 이상`).join(', ')}, 나머지 D)`
    : `상대평가 (${parseCut(cut ?? 'A:20,B:40,C:70').map(([g, v]) => `${g} 상위 ${v}%`).join(', ')}, 나머지 D)`
}

// ---------- 명령 ----------

const NAMES = [
  '김민준', '이서연', '박지호', '정수민', '강현우', '조은서', '윤도현', '임하윤', '장서준', '최예진',
  '권지우', '한승민', '오유진', '서민재', '신하은', '배준서', '송다은', '양현서', '홍지민', '문서영',
  '유채원', '노태윤', '하지안', '전시우', '고나연', '황도윤', '안수아', '남건우', '류서아', '차은우',
]

function generate(count = 20, seed = 20260831) {
  const rng = seeded(seed)
  const n = Math.min(Math.max(Number(count) || 20, 4), NAMES.length)
  // 반마다 강한 카테고리가 하나씩 있다 (반별 비교에서 차이가 보이도록).
  const classBoost = { '1반': '한국사', '2반': '과학', '3반': '지리', '4반': '일반상식' }
  const now = Date.now()
  const students = Array.from({ length: n }, (_, i) => {
    const cls = `${(i % 4) + 1}반`
    const base = 0.5 + rng() * 0.3
    const growth = (rng() - 0.3) * 0.1
    const offset = Object.fromEntries(
      CATEGORIES.map((c) => [c, (rng() - 0.5) * 0.2 + (classBoost[cls] === c ? 0.08 : 0)]),
    )
    const plays = 5 + Math.floor(rng() * 6)
    const records = Array.from({ length: plays }, (_, k) => {
      const t = plays === 1 ? 0 : k / (plays - 1)
      const categoryCorrect = Object.fromEntries(
        CATEGORIES.map((c) => {
          const p = Math.min(0.97, Math.max(0.1, base + offset[c] + growth * t))
          let correct = 0
          for (let q = 0; q < PER_CATEGORY; q++) if (rng() < p) correct++
          return [c, correct]
        }),
      )
      const correctCount = CATEGORIES.reduce((sum, c) => sum + categoryCorrect[c], 0)
      let bonus = 0
      for (let q = 0; q < correctCount; q++) bonus += Math.floor(rng() * 6)
      const createdAt = new Date(now - (plays - k) * 2 * 86400000 - Math.floor(rng() * 86400000)).toISOString()
      return {
        id: `${String(i + 1).padStart(3, '0')}-${k + 1}`,
        nickname: NAMES[i],
        score: correctCount * 10 + bonus,
        correctCount,
        categoryCorrect,
        durationSec: 220 + Math.floor(rng() * 320),
        createdAt,
      }
    })
    return { id: `STU${String(i + 1).padStart(3, '0')}`, name: NAMES[i], class: cls, records }
  })
  mkdirSync(DIR, { recursive: true })
  const data = {
    note: '실습용 가상 데이터입니다. 실제 학생 기록이 아닙니다. records는 앱의 GameRecord와 같은 모양입니다.',
    generatedAt: new Date().toISOString(),
    seed: Number(seed),
    students,
  }
  writeFileSync(DATA, `${JSON.stringify(data, null, 2)}\n`)
  const total = students.reduce((s, st) => s + st.records.length, 0)
  console.log(`가상 학생 ${n}명, 게임 기록 ${total}개 → teacher/student_data.json (시드 ${seed})`)
}

function analyze() {
  const list = summaries(loadData())
  const scores = list.map((s) => s.avgScore)
  console.log(`학생 ${list.length}명 | 전체 평균 ${round1(mean(scores))}점 | 최고 ${Math.max(...scores)}점 | 최저 ${Math.min(...scores)}점`)
  console.log('(평균 점수 = 정답률을 100점 만점으로 환산)')
  console.log('')
  console.log('점수 분포')
  for (const [lo, hi, label] of [[90, 101, '90점 이상'], [80, 90, '80점대'], [70, 80, '70점대'], [60, 70, '60점대'], [50, 60, '50점대'], [0, 50, '50점 미만']]) {
    const k = scores.filter((x) => x >= lo && x < hi).length
    console.log(`  ${label.padEnd(6)}: ${'■'.repeat(k)} ${k}명`)
  }
  console.log('')
  console.log('카테고리별 평균 정답률')
  const catAvg = Object.fromEntries(CATEGORIES.map((c) => [c, round1(mean(list.map((s) => s.category[c])))]))
  for (const c of CATEGORIES) console.log(`  ${c}: ${catAvg[c]}%`)
  const weak = CATEGORIES.reduce((a, b) => (catAvg[b] < catAvg[a] ? b : a))
  console.log(`  → 학급 전체 약점: ${weak}`)
  console.log('')
  console.log('반별')
  for (const cls of [...new Set(list.map((s) => s.class))].sort()) {
    const xs = list.filter((s) => s.class === cls)
    const cat = Object.fromEntries(CATEGORIES.map((c) => [c, round1(mean(xs.map((s) => s.category[c])))]))
    const best = CATEGORIES.reduce((a, b) => (cat[b] > cat[a] ? b : a))
    const worst = CATEGORIES.reduce((a, b) => (cat[b] < cat[a] ? b : a))
    console.log(`  ${cls} (${xs.length}명): 평균 ${round1(mean(xs.map((s) => s.avgScore)))}점, 강점 ${best} ${cat[best]}%, 약점 ${worst} ${cat[worst]}%`)
  }
  console.log('')
  const falling = list.filter((s) => s.trend <= -5)
  console.log(`성적이 떨어지는 학생 (최근 절반이 앞 절반보다 5점 이상 낮음): ${falling.length ? falling.map((s) => `${s.name}(${s.trend})`).join(', ') : '없음'}`)
}

function compare(a, b) {
  const list = summaries(loadData())
  if (a && b) {
    const x = list.find((s) => s.id === a || s.name === a)
    const y = list.find((s) => s.id === b || s.name === b)
    if (!x || !y) {
      console.log(`학생을 찾지 못했습니다: ${!x ? a : b}`)
      process.exit(1)
    }
    const row = (label, f) => console.log(`  ${label.padEnd(8)} ${String(f(x)).padStart(8)} ${String(f(y)).padStart(8)}`)
    console.log(`  ${''.padEnd(8)} ${x.name.padStart(6)} ${y.name.padStart(6)}`)
    row('반', (s) => s.class)
    row('평균점수', (s) => s.avgScore)
    row('게임점수', (s) => s.avgGameScore)
    row('응시', (s) => s.plays)
    for (const c of CATEGORIES) row(c, (s) => `${s.category[c]}%`)
    row('추세', (s) => s.trend)
    return
  }
  console.log('반별 비교 (평균 점수 / 카테고리 정답률)')
  console.log(`  반   인원  평균   ${CATEGORIES.join('  ')}`)
  for (const cls of [...new Set(list.map((s) => s.class))].sort()) {
    const xs = list.filter((s) => s.class === cls)
    const cat = CATEGORIES.map((c) => `${round1(mean(xs.map((s) => s.category[c])))}%`.padStart(6))
    console.log(`  ${cls}  ${String(xs.length).padStart(3)}  ${String(round1(mean(xs.map((s) => s.avgScore)))).padStart(5)}  ${cat.join(' ')}`)
  }
}

function leaderboard(category) {
  const data = loadData()
  const records = data.students.flatMap((s) => s.records)
  const classOf = Object.fromEntries(data.students.map((s) => [s.name, s.class]))
  if (category && !CATEGORIES.includes(category)) {
    console.log(`카테고리는 ${CATEGORIES.join(', ')} 중 하나여야 합니다.`)
    process.exit(2)
  }
  const top = category ? topRankingByCategory(records, category) : topRanking(records)
  console.log(category ? `${category} 순위 (정답 수 → 소요 시간 → 기록 시각)` : '전체 순위 (점수 → 소요 시간 → 기록 시각, 학생마다 최고 기록 하나)')
  top.forEach((r, i) => {
    const value = category ? `${r.categoryCorrect[category]}/${PER_CATEGORY}` : `${r.score}점`
    console.log(`  ${String(i + 1).padStart(2)}위 ${r.nickname} (${classOf[r.nickname]}) ${value}, ${r.correctCount}/${TOTAL} 정답, ${r.durationSec}초`)
  })
}

function report(args) {
  const opt = (name) => {
    const i = args.indexOf(name)
    return i >= 0 ? args[i + 1] : undefined
  }
  const mode = opt('--grading')
  if (!mode) {
    console.log('사용법: node scripts/teacher.mjs report --grading <absolute|relative> [--cut ...]')
    process.exit(2)
  }
  const cut = opt('--cut')
  const data = loadData()
  const list = summaries(data)
  const gradeOf = grader(mode, cut, list)
  const rows = list.map((s, i) => ({ ...s, rank: i + 1, grade: gradeOf(s) }))
  const scores = rows.map((s) => s.avgScore)
  const catAvg = Object.fromEntries(CATEGORIES.map((c) => [c, round1(mean(rows.map((s) => s.category[c])))]))
  const weak = CATEGORIES.reduce((a, b) => (catAvg[b] < catAvg[a] ? b : a))
  const strong = CATEGORIES.reduce((a, b) => (catAvg[b] > catAvg[a] ? b : a))
  const classes = [...new Set(rows.map((s) => s.class))].sort().map((cls) => {
    const xs = rows.filter((s) => s.class === cls)
    return { cls, n: xs.length, avg: round1(mean(xs.map((s) => s.avgScore))) }
  })
  const gradeCount = Object.fromEntries(['A', 'B', 'C', 'D'].map((g) => [g, rows.filter((s) => s.grade === g).length]))
  const needHelp = rows.filter((s) => s.grade === 'D' || s.trend <= -5)
  const suggestions = [
    `학급 전체 약점은 <b>${weak}</b>(평균 정답률 ${catAvg[weak]}%)입니다. 다음 수업에서 ${weak} 카테고리 연습 모드를 과제로 내 보세요.`,
    `강점은 <b>${strong}</b>(${catAvg[strong]}%)입니다. 이 카테고리는 어려운 문제를 추가해 변별력을 높일 수 있습니다.`,
    needHelp.length
      ? `개별 지도가 필요한 학생 ${needHelp.length}명: ${needHelp.map((s) => `${esc(s.name)}(${s.grade}${s.trend <= -5 ? `, 추세 ${s.trend}` : ''})`).join(', ')}.`
      : '개별 지도가 필요한 학생은 없습니다.',
  ]
  const top5 = rows.slice(0, 5)

  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>퀴즈 성적 종합 보고서 ${today()}</title>
<style>
  :root { --ink: #1f2430; --muted: #5b6272; --line: #e3e6ee; --brand: #4b5fb8; --bg: #f4f5fa; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif; color: var(--ink); background: var(--bg); }
  main { max-width: 1040px; margin: 32px auto; padding: 32px; background: #fff; border-radius: 16px; box-shadow: 0 8px 30px rgb(0 0 0 / 0.08); }
  h1 { margin: 0 0 4px; font-size: 26px; text-align: center; }
  .meta { text-align: center; color: var(--muted); font-size: 13px; margin-bottom: 4px; }
  .notice { text-align: center; font-size: 12px; color: #8a5a00; background: #fff6e0; border-radius: 8px; padding: 6px; margin: 12px 0 20px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
  .card { background: linear-gradient(135deg, #5a6fd0, #7a4fae); color: #fff; border-radius: 12px; padding: 16px; text-align: center; }
  .card span { display: block; font-size: 13px; opacity: 0.85; }
  .card b { font-size: 28px; }
  h2 { font-size: 18px; margin: 32px 0 10px; padding-bottom: 6px; border-bottom: 2px solid var(--line); }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { padding: 8px 10px; border-bottom: 1px solid var(--line); text-align: left; }
  th { background: #f7f8fc; color: var(--muted); font-weight: 600; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  .grade { display: inline-block; min-width: 26px; text-align: center; border-radius: 999px; padding: 2px 8px; font-weight: 700; font-size: 12px; }
  .A { background: #dff3e4; color: #1d6b34; } .B { background: #dde9fb; color: #1f4f9a; }
  .C { background: #fdf1d6; color: #8a5a00; } .D { background: #fde0e0; color: #a12a2a; }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 24px; }
  .bar { display: grid; grid-template-columns: 80px 1fr auto; align-items: center; gap: 8px; margin: 6px 0; font-size: 14px; }
  .bar div { height: 12px; background: var(--line); border-radius: 6px; overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--brand); }
  ul.tips li { margin: 6px 0; line-height: 1.6; }
  footer { margin-top: 28px; color: var(--muted); font-size: 12px; }
</style>
</head>
<body>
<main>
  <h1>📊 퀴즈 성적 종합 보고서</h1>
  <p class="meta">생성 일시: ${new Date().toLocaleString('ko-KR')} · 등급 기준: ${gradeRule(mode, cut)}</p>
  ${data.note ? `<p class="notice">${esc(data.note)}</p>` : ''}
  <section class="cards" aria-label="요약">
    <div class="card"><span>총 학생 수</span><b>${rows.length}명</b></div>
    <div class="card"><span>전체 평균</span><b>${round1(mean(scores))}점</b></div>
    <div class="card"><span>최고 점수</span><b>${Math.max(...scores)}점</b></div>
    <div class="card"><span>최저 점수</span><b>${Math.min(...scores)}점</b></div>
  </section>

  <h2>🏆 우수 학생 (상위 5명)</h2>
  ${table(top5)}

  <div class="grid2">
    <section>
      <h2>카테고리별 평균 정답률</h2>
      ${CATEGORIES.map((c) => bar(c, catAvg[c])).join('\n      ')}
    </section>
    <section>
      <h2>반별 평균 점수</h2>
      ${classes.map((c) => bar(`${c.cls} (${c.n}명)`, c.avg, '점')).join('\n      ')}
      <h2>등급 분포</h2>
      ${['A', 'B', 'C', 'D'].map((g) => bar(`${g} 등급`, round1((gradeCount[g] / rows.length) * 100), `% (${gradeCount[g]}명)`)).join('\n      ')}
    </section>
  </div>

  <h2>📝 교육 제안</h2>
  <ul class="tips">${suggestions.map((s) => `<li>${s}</li>`).join('')}</ul>

  <h2>전체 학생</h2>
  ${table(rows, true)}

  <footer>평균 점수는 정답률을 100점 만점으로 환산한 값입니다. 게임 점수는 앱 점수(600점 만점, 빠른 정답 보너스 포함)의 평균입니다.
  만든 명령: node scripts/teacher.mjs report --grading ${mode}${cut ? ` --cut ${cut}` : ''}</footer>
</main>
</body>
</html>
`
  mkdirSync(DIR, { recursive: true })
  const file = join(DIR, `teacher_report_${today()}.html`)
  writeFileSync(file, html)
  console.log(`보고서: teacher/teacher_report_${today()}.html`)
  console.log(`등급 기준: ${gradeRule(mode, cut)}`)
  console.log(`등급 분포: ${['A', 'B', 'C', 'D'].map((g) => `${g} ${gradeCount[g]}명`).join(', ')}`)
  console.log(`상위 5명: ${top5.map((s) => `${s.name} ${s.avgScore}점(${s.grade})`).join(', ')}`)
}

/** 보고서 HTML을 읽어 CSV 두 개로 저장한다: 학생별 상세(report_detailed), 요약(report_summary). */
function exportReport(file) {
  const reports = existsSync(DIR) ? readdirSync(DIR).filter((f) => /^teacher_report_\d{4}-\d{2}-\d{2}\.html$/.test(f)).sort() : []
  const path = file ?? (reports.length ? join(DIR, reports.at(-1)) : undefined)
  if (!path || !existsSync(path)) {
    console.log(`보고서 HTML을 찾지 못했습니다: ${file ?? 'teacher/teacher_report_<날짜>.html'}. 먼저 /create-report를 실행하세요.`)
    process.exit(1)
  }
  const html = readFileSync(path, 'utf8')
  const date = basename(path).match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? today()
  const text = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim()
  const cells = (row) => [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((m) => text(m[1]))

  // 전체 학생 표: 순위, 학생ID, 이름, 반, 평균 점수, 평균 게임 점수, 응시, 약점, 등급
  const section = html.split('<h2>전체 학생</h2>')[1]
  const rows = section ? [...section.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => cells(m[1])).filter((c) => c.length === 9) : []
  const students = rows.filter((c) => /^\d+$/.test(c[0]))
  if (students.length === 0) {
    console.log(`${basename(path)}에서 전체 학생 표를 찾지 못했습니다.`)
    process.exit(1)
  }
  const num = (s) => s.replace(/[^\d.]/g, '')
  const detailed = [
    ['순위', '학생ID', '이름', '반', '평균점수', '평균게임점수', '퀴즈횟수', '약점카테고리', '등급'],
    ...students.map((c) => [c[0], c[1], c[2], c[3], num(c[4]), num(c[5]), num(c[6]), c[7], c[8]]),
  ]

  const summary = [['항목', '값']]
  const rule = html.match(/등급 기준: ([^<]+)<\/p>/)?.[1]
  summary.push(['보고서', basename(path)], ['등급 기준', rule ? text(rule) : ''])
  for (const m of html.matchAll(/<div class="card"><span>([^<]+)<\/span><b>([^<]+)<\/b><\/div>/g)) summary.push([m[1], m[2]])
  for (const m of html.matchAll(/<div class="bar"><span>([^<]+)<\/span><div>[\s\S]*?<\/div><span>([^<]+)<\/span><\/div>/g)) summary.push([text(m[1]), text(m[2])])

  const csv = (table) => '﻿' + table.map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\r\n') + '\r\n'
  mkdirSync(DIR, { recursive: true })
  writeFileSync(join(DIR, `report_detailed_${date}.csv`), csv(detailed))
  writeFileSync(join(DIR, `report_summary_${date}.csv`), csv(summary))
  console.log(`읽은 보고서: teacher/${basename(path)}`)
  console.log(`학생 상세: teacher/report_detailed_${date}.csv (${students.length}명)`)
  console.log(`요약: teacher/report_summary_${date}.csv (${summary.length - 1}항목)`)
}

function table(rows, full = false) {
  const head = full
    ? '<th class="num">순위</th><th>학생ID</th><th>이름</th><th>반</th><th class="num">평균 점수</th><th class="num">평균 게임 점수</th><th class="num">응시</th><th>약점</th><th>등급</th>'
    : '<th class="num">순위</th><th>이름</th><th>반</th><th class="num">평균 점수</th><th>등급</th>'
  const body = rows
    .map((s) =>
      full
        ? `<tr><td class="num">${s.rank}</td><td>${s.id}</td><td>${esc(s.name)}</td><td>${s.class}</td><td class="num">${s.avgScore}점</td><td class="num">${s.avgGameScore}점</td><td class="num">${s.plays}회</td><td>${s.weakest}</td><td><span class="grade ${s.grade}">${s.grade}</span></td></tr>`
        : `<tr><td class="num">${s.rank}</td><td>${esc(s.name)}</td><td>${s.class}</td><td class="num">${s.avgScore}점</td><td><span class="grade ${s.grade}">${s.grade}</span></td></tr>`,
    )
    .join('\n')
  return `<table><thead><tr>${head}</tr></thead><tbody>\n${body}\n</tbody></table>`
}

function bar(label, value, unit = '%') {
  return `<div class="bar"><span>${label}</span><div><i style="width:${Math.min(100, value)}%"></i></div><span>${value}${unit}</span></div>`
}

function esc(text) {
  return String(text).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])
}

const [command, ...args] = process.argv.slice(2)
const commands = {
  generate: () => generate(args[0], args[1]),
  analyze,
  compare: () => compare(args[0], args[1]),
  leaderboard: () => leaderboard(args[0]),
  report: () => report(args),
  export: () => exportReport(args[0]),
}
if (!commands[command]) {
  console.log('사용법: node scripts/teacher.mjs <generate|analyze|compare|leaderboard|report|export>')
  process.exit(2)
}
commands[command]()
