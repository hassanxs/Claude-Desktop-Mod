import { expect, mock, test } from 'claude-code/testing'
import type {
  AgentInfo,
  On,
  RenderSurface,
  SessionContextBreakdown,
  SessionMeasureInput,
  SessionRateLimit,
  VcsStatusResult,
  VcsWorkingCopy,
} from 'claude-code'

import { dayKey, exactTime } from '../hooks/format'
import {
  CHOICES,
  NUMBERS,
  ROWS,
  SECTIONS,
  TEXTS,
  TOGGLES,
} from '../hooks/settings'

const NOW = Date.parse('2026-01-01T12:00:00Z')
const BAND = {
  plugin: 'usage-bar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 12,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 12 },
    view: {},
  },
} as const
const BUSY = { ...BAND, props: { ...BAND.props, isWorking: true } } as const
const START = { cwd: '/work', surface: 'desktop', isInteractive: true } as const

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

const REPO: VcsWorkingCopy = {
  vcs: 'git',
  root: '/work',
  mainRoot: '/work',
  revision: null,
  branch: 'main',
  defaultBranch: 'main',
  remote: null,
}

const CHANGES: VcsStatusResult = {
  changes: [
    { path: 'a.ts', state: 'modified' },
    { path: 'b.png', state: 'modified' },
    { path: 'new.ts', state: 'untracked' },
  ],
  unpublished: 0,
}

const agent = (n: number, status: AgentInfo['status']): AgentInfo => ({
  id: `a${n}`,
  description: `Researcher ${n}`,
  type: 'general-purpose',
  status,
  kind: 'local_agent',
  taskStatus: 'running',
  label: `Researcher ${n}`,
  startTime: NOW - 125_000,
  cwd: '/work',
  model: 'claude-haiku-5-5',
  tokenCount: 12_300,
  tokenSamples: [],
  hasRow: true,
})

// 9% after 3h 28m, and 32% after about 5 days: neither fills before it resets.
const LIMITS: SessionRateLimit[] = [
  { kind: 'five_hour', percentUsed: 9, resetsAt: '2026-01-01T13:32:00Z' },
  { kind: 'seven_day', percentUsed: 32, resetsAt: '2026-01-03T14:42:00Z' },
]

const BREAKDOWN = {
  categories: [
    { name: 'Skills', tokens: 2_000, color: 'x', isDeferred: false, kind: 'used' },
    { name: 'Messages', tokens: 50_000, color: 'x', isDeferred: false, kind: 'used' },
    { name: 'Free space', tokens: 300_000, color: 'x', isDeferred: false, kind: 'free' },
  ],
  totalTokens: 52_000,
  maxTokens: 400_000,
  rawMaxTokens: 400_000,
  autocompactSource: 'auto',
  isAutoCompactEnabled: true,
  apiUsage: null,
  percentage: 13,
  gridRows: [],
  model: 'claude-opus-5-5',
  memoryFiles: [],
  mcpTools: [],
  agents: [],
} satisfies SessionContextBreakdown

// Stands for the engine; a test changes `world` to move the session on.
const engine = (on: On, stored: Record<string, unknown> = {}) => {
  const world = {
    startedAt: NOW - 30_000,
    agents: [] as AgentInfo[],
    copy: null as VcsWorkingCopy | null,
    status: { unknown: 'not trusted' } as VcsStatusResult,
    limits: LIMITS,
    percent: 19,
    hasReadings: true,
    isRemote: false,
    isGitMissing: false,
    isToolFailing: false,
    isToolRefused: false,
    isCommandRefused: false,
    isCopyRefused: false,
    isPcBroken: false,
    cpu: 37,
    drives:
      'C,500090007552,128777031680\r\nD,1021622349824,162459312128\r\nE,2000381014016,1800342912614\r\n',
    gpuLine: '12, 2048, 8192, 47.97',
    beeps: [] as number[],
    beepSounds: new Set<string>(),
    isBeepBroken: false,
    cwd: '/work',
    cost: 0.3,
    pcRuns: [] as (readonly string[])[],
    noises: [] as Record<string, string>[],
    isNoiseBroken: false,
    notices: [] as Record<string, string>[],
    noticeCommands: new Set<string>(),
    isNoticeBroken: false,
    duringNotice: undefined as (() => Promise<void>) | undefined,
    noiseCommands: new Set<string>(),
    surfaces: ['desktop'] as RenderSurface[],
    filled: [] as string[],
    fill: 'filled' as 'filled' | 'refused' | 'unanswered',
    details: [] as string[],
    opened: [] as string[],
    closed: [] as string[],
    copied: [] as string[],
    stopped: [] as string[],
    commands: [] as string[],
    gitRuns: [] as (readonly string[])[],
    gitAll: [] as (readonly string[])[],
    toasts: [] as string[],
    duringTool: undefined as (() => Promise<void>) | undefined,
  }
  const clock = mock.clock(on, { now: NOW })
  // JSON text, as the engine keeps it.
  const store = new Map(
    Object.entries(stored).map(([key, value]) => [key, JSON.stringify(value)]),
  )
  on('store.get', (_, e) => {
    const value = store.get(e.key)
    return { value: value === undefined ? undefined : JSON.parse(value) }
  })
  on('store.set', (_, e) => {
    store.set(e.key, JSON.stringify(e.value))
    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    store.delete(e.key)
    return { value: undefined }
  })
  on('store.keys', () => ({ value: [...store.keys()] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('session.turns', () => ({ value: 1 }))
  on('session.cwd', () => ({ value: world.cwd }))
  on('session.surfaces', () => ({ value: world.surfaces }))
  on('prompt.fill', (_, e) => {
    if (world.fill !== 'filled') return { isFilled: false, text: '', cursor: 0 }
    world.filled.push(`${e.mode}: ${e.text}`)
    return { isFilled: true, text: e.text, cursor: 0 }
  })
  on('session.id', () => ({ value: 'this-session' }))
  on('command.register', (_, e) => {
    if (world.isCommandRefused) throw new Error('name taken')
    world.commands.push(e.name)
    return { value: { command: e.name } }
  })
  on('ui.open', (_, e) => {
    world.opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.close', (_, e) => {
    world.closed.push(e.id)
    return { value: undefined }
  })
  on('ui.copy', (_, e) => {
    world.copied.push(e.text)
    return {
      value: world.isCopyRefused
        ? { isCopied: false, reason: 'no-surface' }
        : { isCopied: true },
    }
  })
  on('turn.abort', (_, e) => {
    world.stopped.push(e.turnId)
    return { value: undefined }
  })
  on('agent.list', () => ({ value: world.agents }))
  // A repository at /work, read from its files; trusted when it has a status.
  on('fs.read', (_, e) => {
    if (world.isRemote) throw new Error('files are on another machine')
    const copy = world.copy
    // The engine makes paths whole: /work is D:\\work on Windows.
    const path = e.path.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')
    if (copy !== null && path === '/work/.git/HEAD') {
      return {
        value:
          copy.branch === null
            ? '0123456789abcdef0123456789abcdef01234567\n'
            : `ref: refs/heads/${copy.branch}\n`,
      }
    }
    throw new Error(`no such file: ${e.path}`)
  })
  on('session.root', () => ({
    value: world.status.changes === undefined ? '/elsewhere' : '/work',
  }))
  on('process.run', async (_, e) => {
    if (e.argv.join(' ').includes('USAGE_BAR_BEEP')) {
      world.beeps.push(Number(e.init?.env?.USAGE_BAR_BEEPS))
      world.beepSounds.add(e.init?.env?.USAGE_BAR_BEEP ?? '')
      return {
        value: {
          exitCode: world.isBeepBroken ? 1 : 0,
          stdout: '',
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      }
    }
    if (e.argv.join(' ').includes('NotifyIcon')) {
      world.notices.push({ ...e.init?.env })
      world.noticeCommands.add(e.argv.join(' '))
      await world.duringNotice?.()
      return {
        value: {
          exitCode: world.isNoticeBroken ? 1 : 0,
          stdout: '',
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      }
    }
    if (e.argv.join(' ').includes('USAGE_BAR_SOUND')) {
      world.noises.push({ ...e.init?.env })
      world.noiseCommands.add(e.argv.join(' '))
      return {
        value: {
          exitCode: world.isNoiseBroken ? 1 : 0,
          stdout: '',
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      }
    }
    if (e.argv[0] !== 'git') {
      world.pcRuns.push(e.argv)
      if (world.isPcBroken) throw new Error('not found')
      return {
        value: {
          exitCode: 0,
          stdout:
            e.argv[0] === 'nvidia-smi'
              ? `${world.gpuLine}\n`
              : `32961912,10009712,${
                  e.init?.env?.USAGE_BAR_CPU ? world.cpu : -1
                }\r\n${world.drives}`,
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      }
    }
    world.gitAll.push(e.argv)
    if (world.isGitMissing) throw new Error('git not found')
    const reply = (stdout: string) => ({
      value: {
        exitCode: 0,
        stdout,
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    })
    if (e.argv.includes('status')) {
      return reply(
        (world.status.changes ?? [])
          .map(one => `${one.state === 'untracked' ? '??' : ' M'} ${one.path}\0`)
          .join(''),
      )
    }
    if (e.argv.includes('rev-list')) {
      return reply(`${world.status.unpublished ?? 0}\n`)
    }
    world.gitRuns.push(e.argv)
    return {
      value: {
        exitCode: 0,
        stdout: '120\t35\ta.ts\n-\t-\tb.png\n',
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })
  on('ui.toast', (_, e) => {
    world.toasts.push(e.text)
    return { value: undefined }
  })
  on('tool.call', async () => {
    await world.duringTool?.()
    if (world.isToolFailing) throw new Error('tool broke')
    if (world.isToolRefused) return { deny: 'no' }
    return { result: { marker: 'untouched' } }
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('session.usage', (_, e) => {
    if (e.breakdown !== undefined) world.details.push(e.breakdown)
    return {
    value: world.hasReadings
      ? {
          startedAt: world.startedAt,
          context: {
            tokens: 76_000,
            window: 400_000,
            percent: world.percent,
            ...(e.breakdown === undefined ? {} : { breakdown: BREAKDOWN }),
          },
          rateLimits: world.limits,
          cost: { usd: world.cost },
        }
      : {
          startedAt: world.startedAt,
          context: { window: 1_000_000 },
          rateLimits: [],
        },
    }
  })
  return { world, clock, store }
}

const measure = (five: number): SessionMeasureInput => ({
  context: { window: 400_000 },
  rateLimits: [
    {
      kind: 'five_hour',
      percentUsed: five,
      resetsAt: '2026-01-01T13:32:00Z',
    },
  ],
  changed: ['rateLimits'],
})

const TURN = {
  answer: 'done',
  durationMs: 153_000,
  isAborted: false,
  reason: 'answer',
  turnId: 't1',
  usage: {
    input_tokens: 2_000,
    output_tokens: 500,
    cache_read_input_tokens: 93_000,
    cache_creation_input_tokens: 5_000,
    model: 'claude-opus-5-5',
  },
} as const

test('shows every figure on every surface', async ($, on) => {
  const { world, clock } = engine(on)
  world.copy = REPO
  world.status = CHANGES
  await $.session.start(START)
  await clock.settle()

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    for (const text of [
      /\/work/,
      /🌿 main · 3 files \+120 −35/,
      /session <1m · 1 prompt · est\. \$0\.30/,
      /^19%$/,
      /76k \/ 400k/,
      /^9%$/,
      /resets in 1h 32m/,
      /^32%$/,
      /resets in 2d 2h/,
    ]) {
      expect(await ui.find({ type: 'Text', text })).toBeDefined()
    }
    expect(
      await ui.find({ type: 'Text', text: /est\. full|Context is/ }),
    ).toBe(undefined)
    await ui.unmount()
  }
})

test('a fresh session outside a repository draws no extra rows', async ($, on) => {
  const { world, clock } = engine(on)
  world.hasReadings = false
  await $.session.start(START)
  await clock.settle()

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /1M window/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /no reading yet/ })).toBeDefined()
    expect(
      await ui.find({ type: 'Text', text: /🌿|Last turn|⏳|more|Working|files/ }),
    ).toBe(undefined)
    await ui.unmount()
  }
  expect(world.gitRuns.length).toBe(0)
})

test('git runs only where the folder is trusted, and may fail', async ($, on) => {
  const { world, clock } = engine(on)
  world.copy = REPO
  await $.session.start(START)
  await clock.settle()

  // Not trusted: the branch alone, and no git.
  const untrusted = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await untrusted.find({ type: 'Text', text: /^🌿 main$/ }),
  ).toBeDefined()
  await untrusted.unmount()
  expect(world.gitAll.length).toBe(0)

  // No git: the branch still, read from the files, and no counts.
  world.status = CHANGES
  world.isGitMissing = true
  await clock.advance(60_000)
  const missing = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await missing.find({ type: 'Text', text: /^🌿 main$/ })).toBeDefined()
  await missing.unmount()
  expect(world.gitAll.length).toBe(1)

  // With git: every git run is read-only, and uses the safe options.
  world.isGitMissing = false
  await clock.advance(60_000)
  for (const argv of world.gitAll) {
    expect(argv.slice(0, 6)).toEqual([
      'git',
      '--no-optional-locks',
      '-c',
      'core.fsmonitor=false',
      '-c',
      'core.untrackedCache=false',
    ])
    expect(['status', 'diff', 'rev-list']).toContain(argv[6])
  }
  // A detached HEAD: no branch name, and the counts stay.
  world.copy = { ...REPO, branch: null }
  await clock.advance(60_000)
  const detached = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await detached.find({ type: 'Text', text: /^3 files \+120 −35$/ }),
  ).toBeDefined()
  await detached.unmount()

  // Out of reach: no branch, and the rest of the bar stays.
  world.isRemote = true
  await clock.advance(60_000)
  const remote = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await remote.find({ type: 'Text', text: /^19%$/ })).toBeDefined()
  expect(await remote.find({ type: 'Text', text: /🌿/ })).toBe(undefined)
  await remote.unmount()
})

test('the last turn shows its length, model, cache and idle time', async ($, on) => {
  const { world, clock } = engine(on)
  await $.turn.complete(TURN)
  await clock.advance(120_000)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(
      await ui.find({
        type: 'Text',
        text: /Last turn 2m 33s on claude-opus-5-5 · cache 93% · idle 2m/,
      }),
    ).toBeDefined()
    await ui.unmount()
  }

  // A working session is not idle.
  const busy = await $.ui.mount({ ...BUSY, surface: 'desktop' })
  expect(await busy.find({ type: 'Text', text: /cache 93%$/ })).toBeDefined()
  await busy.unmount()

  // `/clear` starts the session over.
  world.startedAt = NOW + 60_000
  const cleared = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await cleared.find({ type: 'Text', text: /Last turn/ })).toBe(undefined)
  await cleared.unmount()
})

test("an agent's turn is not the last turn, and an interrupt has no usage", async ($, on) => {
  const { clock } = engine(on)
  await $.turn.complete({ ...TURN, agentId: 'a1' })
  await clock.advance(2_000)

  const before = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await before.find({ type: 'Text', text: /Last turn/ })).toBe(undefined)
  await before.unmount()

  await $.turn.complete({
    answer: '',
    durationMs: 4_000,
    isAborted: true,
    reason: 'aborted',
    turnId: 't2',
  })
  const after = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await after.find({ type: 'Text', text: /^Last turn 4s · idle <1m$/ }),
  ).toBeDefined()
  await after.unmount()
})

test('the timer runs by itself and the current tool comes and goes', async ($, on) => {
  const { world, clock } = engine(on)
  await $.turn.start({ text: 'go', turnId: 't1' })
  const ui = await $.ui.mount({ ...BUSY, surface: 'desktop' })
  await clock.advance(12_000)
  expect(
    await ui.find({ type: 'Text', text: /^Working 12s · 0 tools used$/ }),
  ).toBeDefined()

  let seen = false
  world.duringTool = async () => {
    const during = await $.ui.mount({ ...BUSY, surface: 'desktop' })
    seen =
      (await during.find({
        type: 'Text',
        text: /Running: do_thing · 1 tool used$/,
      })) !== undefined
    await during.unmount()
  }
  // A made-up tool: typed loosely, as matching it to every real one is too deep.
  const callAny = $.tool.call as unknown as (input: {
    tool: string
    command?: string
    agentId?: string
  }) => Promise<{ result?: unknown }>
  const ran = await callAny({ tool: 'mcp__server__do_thing' })
  expect(seen).toBe(true)
  expect(ran.result).toEqual({ marker: 'untouched' })

  // An agent's tools are not the main conversation's.
  world.duringTool = undefined
  await callAny({ tool: 'Bash', command: 'ls', agentId: 'a1' })
  await clock.advance(1_000)
  expect(
    await ui.find({ type: 'Text', text: /^Working 13s · 1 tool used$/ }),
  ).toBeDefined()

  // A tool that fails does not stay on the bar.
  world.isToolFailing = true
  await callAny({ tool: 'Bash', command: 'ls' }).catch(() => undefined)
  await clock.advance(1_000)
  expect(await ui.find({ type: 'Text', text: /Running:/ })).toBe(undefined)

  await $.turn.complete(TURN)
  expect(await ui.find({ type: 'Text', text: /Working/ })).toBe(undefined)
  await ui.unmount()
})

test('alerts show once a level, and again after a drop', async ($, on) => {
  const { world } = engine(on)
  await $.session.measure(measure(74))
  expect(world.toasts).toEqual([])
  await $.session.measure(measure(75))
  await $.session.measure(measure(80))
  expect(world.toasts).toEqual(['5-hour limit 75% used, resets in 1h 32m'])
  await $.session.measure(measure(91))
  await $.session.measure(measure(95))
  expect(world.toasts.length).toBe(2)

  await $.session.measure(measure(2))
  await $.session.measure(measure(92))
  expect(world.toasts.length).toBe(3)
})

test('a forecast shows only when a limit fills before it resets', async ($, on) => {
  const { world } = engine(on)
  const draw = async (percentUsed: number, resetsAt: string) => {
    world.limits = [{ kind: 'five_hour', percentUsed, resetsAt }]
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const found = await ui.find({
      type: 'Text',
      text: /^(est\. full in .*|limit reached)$/,
    })
    await ui.unmount()
    return found?.text
  }

  // 60% in 2h: the other 40% takes 1h 20m, and the reset is 3h away.
  expect(await draw(60, '2026-01-01T15:00:00Z')).toBe('est. full in 1h 20m')
  expect(await draw(20, '2026-01-01T15:00:00Z')).toBe(undefined)
  // Five minutes in is too soon to say.
  expect(await draw(30, '2026-01-01T16:55:00Z')).toBe(undefined)
  expect(await draw(100, '2026-01-01T15:00:00Z')).toBe('limit reached')
  // A reading from before the reset says nothing.
  expect(await draw(100, '2026-01-01T11:00:00Z')).toBe(undefined)
})

test('a restart shows the last reading with its age until a live one', async ($, on) => {
  const { world, clock } = engine(on)
  await $.session.measure({
    context: { window: 400_000 },
    rateLimits: LIMITS,
    changed: ['rateLimits'],
  })

  // A restarted process has none, and says so: the kept ones must survive it.
  world.limits = []
  await $.session.measure({
    context: { window: 400_000 },
    rateLimits: [],
    changed: ['context'],
  })
  await $.session.start(START)
  await clock.advance(5 * 60_000)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /^9%$/ })).toBeDefined()
    expect(
      await ui.find({ type: 'Text', text: /^resets in 1h 27m · 5m ago$/ }),
    ).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^32%$/ })).toBeDefined()
    await ui.press({ key: 'toggle-view' })
    expect(await ui.find({ type: 'Text', text: /5-hour ~ 9%/ })).toBeDefined()
    await ui.press({ key: 'toggle-view' })
    await ui.unmount()
  }

  // The first response's reading takes over.
  world.limits = [
    { kind: 'five_hour', percentUsed: 11, resetsAt: '2026-01-01T13:32:00Z' },
    { kind: 'seven_day', percentUsed: 33, resetsAt: '2026-01-03T14:42:00Z' },
  ]
  const live = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await live.find({ type: 'Text', text: /^11%$/ })).toBeDefined()
  expect(await live.find({ type: 'Text', text: / ago/ })).toBe(undefined)
  await live.unmount()

  // Past the 5-hour reset its old figure is wrong; the weekly one still holds.
  world.limits = []
  await clock.advance(2 * 3_600_000)
  const later = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await later.find({ type: 'Text', text: /^9%$/ })).toBe(undefined)
  expect(
    await later.find({ type: 'Text', text: /no reading yet/ }),
  ).toBeDefined()
  expect(await later.find({ type: 'Text', text: /^32%$/ })).toBeDefined()
  await later.unmount()
})

test('a damaged saved reading is ignored', async ($, on) => {
  const { world } = engine(on, {
    lastLimits: { savedAt: NOW, limits: [null, { kind: 'five_hour' }] },
  })
  world.limits = []
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /no reading yet/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^19%$/ })).toBeDefined()
  await ui.unmount()
})

test('a full context suggests what to do', async ($, on) => {
  const { world } = engine(on)
  world.percent = 75
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await ui.find({ type: 'Text', text: /Context is 75% full\. Use \/compact/ }),
  ).toBeDefined()
  await ui.unmount()
})

test('active agents show details, five at most, and leave when done', async ($, on) => {
  const { world, clock } = engine(on)
  world.agents = [
    agent(0, 'completed'),
    ...[1, 2, 3, 4, 5, 6, 7].map(n => agent(n, 'running')),
  ]

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /Researcher 1/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Researcher 5/ })).toBeDefined()
    expect(
      await ui.find({
        type: 'Text',
        text: /^general-purpose · 2m 5s · 12k tokens · haiku-5-5$/,
      }),
    ).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Researcher [067]/ })).toBe(
      undefined,
    )
    expect(await ui.find({ type: 'Text', text: /^\+2 more$/ })).toBeDefined()
    await ui.unmount()
  }

  // Their times move with no event, and the last one leaves by itself.
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await clock.advance(5_000)
  expect(await ui.find({ type: 'Text', text: /2m 10s/ })).toBeDefined()
  world.agents = world.agents.map(one => ({ ...one, status: 'completed' }))
  await clock.advance(5_000)
  expect(await ui.find({ type: 'Text', text: /⏳/ })).toBe(undefined)
  await ui.unmount()
})

test('the button switches the view on every surface', async ($, on) => {
  const { world } = engine(on)
  world.agents = [agent(1, 'running')]

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /76k/ })).toBeDefined()
    await ui.press({ key: 'toggle-view' })
    expect(await ui.find({ type: 'Text', text: /76k/ })).toBe(undefined)
    expect(await ui.find({ type: 'Text', text: /Weekly 32%/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /⏳ 1 agent$/ })).toBeDefined()
    await ui.press({ key: 'toggle-view' })
    expect(await ui.find({ type: 'Text', text: /76k/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a new session keeps the saved view', async ($, on) => {
  engine(on, { isCompact: true })
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /76k/ })).toBe(undefined)
  await ui.unmount()
})

const PANE = {
  plugin: 'usage-bar',
  component: 'Pane',
  requestId: 'usage-bar-settings',
  props: {
    title: 'Usage bar settings',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

test('the gear opens the panel in both views, and Done closes it', async ($, on) => {
  const { world } = engine(on)

  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await bar.press({ key: 'open-settings' })
  await bar.press({ key: 'toggle-view' })
  await bar.press({ key: 'open-settings' })
  expect(world.opened).toEqual(['usage-bar-settings', 'usage-bar-settings'])
  await bar.unmount()

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'close-settings' })
  expect(world.closed).toEqual(['usage-bar-settings'])
  await pane.unmount()
})

test('a change shows in the open bar at once, on every surface', async ($, on) => {
  const { world } = engine(on)
  world.agents = [agent(1, 'running'), agent(2, 'running')]
  await $.turn.complete(TURN)
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })

  for (const surface of SURFACES) {
    const pane = await $.ui.mount({ ...PANE, surface })
    await pane.press({ key: 'section-Rows' })
    expect(await bar.find({ type: 'Text', text: /Last turn/ })).toBeDefined()
    await pane.press({ key: 'toggle-show_last_turn' })
    expect(
      (await pane.find({ key: 'toggle-show_last_turn' }))?.text,
    ).toContain('Off')
    expect(await bar.find({ type: 'Text', text: /Last turn/ })).toBe(undefined)
    await pane.press({ key: 'toggle-show_last_turn' })

    await pane.unmount()
  }

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Agents' })
  for (let i = 0; i < 12; i++) await pane.press({ key: 'less-max_agents' })
  expect(await pane.find({ type: 'Text', text: /^1$/ })).toBeDefined()
  expect(await bar.find({ type: 'Text', text: /^\+1 more$/ })).toBeDefined()
  for (let i = 0; i < 12; i++) await pane.press({ key: 'more-max_agents' })
  expect(await pane.find({ type: 'Text', text: /^10$/ })).toBeDefined()
  await pane.unmount()
  await bar.unmount()
})

test('levels stay in range and in order, and change the alerts', async ($, on) => {
  const { world } = engine(on)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await pane.press({ key: 'section-Alerts' })

  // Warning stops at the high level (90), and high will not go below it.
  for (let i = 0; i < 6; i++) await pane.press({ key: 'more-warn_percent' })
  for (let i = 0; i < 3; i++) await pane.press({ key: 'less-high_percent' })
  await $.session.measure(measure(89))
  expect(world.toasts).toEqual([])
  await $.session.measure(measure(90))
  expect(world.toasts.length).toBe(1)

  // High stops at 100%, and a warning at 1%; from there it steps to 5%.
  for (let i = 0; i < 5; i++) await pane.press({ key: 'more-high_percent' })
  expect(await pane.find({ type: 'Text', text: /^100%$/ })).toBeDefined()
  for (let i = 0; i < 30; i++) {
    await pane.press({ key: 'less-context_warn_percent' })
  }
  expect(await pane.find({ type: 'Text', text: /^1%$/ })).toBeDefined()
  await pane.press({ key: 'more-context_warn_percent' })
  expect(await pane.find({ type: 'Text', text: /^5%$/ })).toBeDefined()

  // Alerts turned off here stay quiet.
  await pane.press({ key: 'toggle-limit_alerts' })
  await $.session.measure(measure(100))
  expect(world.toasts.length).toBe(1)
  await pane.unmount()
})

test('Git hidden in the panel stops running, and shown starts at once', async ($, on) => {
  const { world, clock } = engine(on)
  world.copy = REPO
  world.status = CHANGES
  await $.session.start(START)
  await clock.settle()
  expect(world.gitRuns.length).toBe(1)

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Git' })
  await pane.press({ key: 'toggle-show_git' })
  await clock.advance(120_000)
  expect(world.gitRuns.length).toBe(1)
  await pane.press({ key: 'toggle-show_git' })
  expect(world.gitRuns.length).toBe(2)
  await pane.unmount()
})

test('choices outlive a restart, and damaged ones are dropped', async ($, on) => {
  const { world } = engine(on, {
    prefs: {
      show_last_turn: false,
      show_agents: 'no',
      max_agents: 99,
      warn_percent: null,
      context_warn_percent: 10,
      stray: true,
    },
  })
  world.agents = [1, 2, 3, 4, 5, 6].map(n => agent(n, 'running'))
  await $.session.start(START)
  await $.turn.complete(TURN)

  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await bar.find({ type: 'Text', text: /Last turn/ })).toBe(undefined)
  expect(await bar.find({ type: 'Text', text: /Context is 19%/ })).toBeDefined()
  expect(await bar.find({ type: 'Text', text: /^\+1 more$/ })).toBeDefined()
  await bar.unmount()

  // What a press saves is what the next start reads.
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Agents' })
  await pane.press({ key: 'toggle-show_agents' })
  await $.session.start(START)
  expect((await pane.find({ key: 'toggle-show_agents' }))?.text).toContain(
    'Off',
  )
  await pane.press({ key: 'section-Rows' })
  expect((await pane.find({ key: 'toggle-show_last_turn' }))?.text).toContain(
    'Off',
  )
  await pane.unmount()
})

test(
  'Reset returns to settings.json, which the panel overrides',
  { options: { max_agents: 3, show_forecast: false } },
  async ($, on) => {
    engine(on)
    const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await pane.press({ key: 'section-Agents' })
    await pane.press({ key: 'more-max_agents' })
    expect(await pane.find({ type: 'Text', text: /^4$/ })).toBeDefined()
    await pane.press({ key: 'section-Usage' })
    await pane.press({ key: 'toggle-show_forecast' })
    expect((await pane.find({ key: 'toggle-show_forecast' }))?.text).toContain(
      'On',
    )
    await pane.press({ key: 'reset-settings' })
    await $.session.start(START)
    expect((await pane.find({ key: 'toggle-show_forecast' }))?.text).toContain(
      'Off',
    )
    await pane.press({ key: 'section-Agents' })
    expect(await pane.find({ type: 'Text', text: /^3$/ })).toBeDefined()
    await pane.unmount()
  },
)

const DETAILS = {
  ...PANE,
  requestId: 'usage-bar-details',
  props: { ...PANE.props, title: 'Usage details' },
} as const

// Turns settings on as a saved session would have them.
const saved = (...keys: string[]) => ({
  prefs: Object.fromEntries(keys.map(key => [key, true])),
})

test('a failed command setup leaves the bar working', async ($, on) => {
  const { world } = engine(on, { isCompact: true })
  world.isCommandRefused = true
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Weekly 32%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /76k/ })).toBe(undefined)
  await ui.unmount()
})

test('every setting has a control, in some section, on every surface', async ($, on) => {
  engine(on)
  for (const surface of SURFACES) {
    const pane = await $.ui.mount({ ...PANE, surface })
    const seen = new Set<string>()
    for (const name of SECTIONS) {
      await pane.press({ key: `section-${name}` })
      for (const key of [
        ...TOGGLES.map(one => `toggle-${one.key}`),
        ...NUMBERS.map(one => `more-${one.key}`),
        ...CHOICES.map(one => `choice-${one.key}`),
        ...TEXTS.map(one => `text-${one.key}`),
        ...ROWS.map(one => `up-${one.id}`),
      ]) {
        if ((await pane.find({ key })) !== undefined) seen.add(key)
      }
    }
    expect(seen.size).toBe(
      TOGGLES.length +
        NUMBERS.length +
        CHOICES.length +
        TEXTS.length +
        ROWS.length,
    )
    await pane.unmount()
  }
})

test('presets change what is shown and keep the look', async ($, on) => {
  const { world } = engine(on, { prefs: { theme: 'ocean', bar_length: 150 } })
  await $.session.start(START)
  await $.turn.complete(TURN)
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await pane.press({ key: 'preset-Minimal' })
  expect(
    await bar.find({ type: 'Text', text: /\/work|Last turn|session|76k/ }),
  ).toBe(undefined)
  expect(await bar.find({ type: 'Text', text: /^Weekly$/ })).toBeDefined()
  // The way back is always there.
  expect(await bar.find({ key: 'open-settings' })).toBeDefined()

  await pane.press({ key: 'preset-Everything' })
  expect(await bar.find({ key: 'copy-path' })).toBeDefined()
  // With its own icon, now Everything shows every row icon.
  expect(await bar.find({ type: 'Text', text: /^🎮 GPU$/ })).toBeDefined()
  expect(world.details).toEqual(['summary'])

  await pane.press({ key: 'preset-Balanced' })
  expect(await bar.find({ type: 'Text', text: /Last turn/ })).toBeDefined()
  expect(await bar.find({ type: 'Text', text: /GPU/ })).toBe(undefined)
  const svg = await bar.find({ type: 'Svg' })
  expect(svg?.props.width).toBe(300)
  expect(String(svg?.props.source)).toContain('#0d9488')
  await pane.unmount()
  await bar.unmount()
})

test('themes, custom colors, sizes, icons and labels change the bar', async ($, on) => {
  const { world } = engine(on)
  world.agents = [agent(1, 'running')]
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const source = async () =>
    String((await bar.find({ type: 'Svg' }))?.props.source)

  await pane.select({ key: 'choice-theme', value: 'violet' })
  expect(await source()).toContain('#8b5cf6')
  await pane.input({ key: 'text-color_normal', text: '#12AB34' })
  expect(await source()).toContain('#12ab34')

  // Nothing but a color gets in the drawing.
  await pane.input({ key: 'text-color_normal', text: '"/><script>' })
  expect(await source()).toContain('#12ab34')
  expect(world.toasts).toEqual(['Use a color like #2f7de1'])

  await pane.press({ key: 'more-bar_thickness' })
  await pane.press({ key: 'less-bar_length' })
  const svg = await bar.find({ type: 'Svg' })
  expect(svg?.props.height).toBe(8)
  expect(svg?.props.width).toBe(150)

  await pane.select({ key: 'choice-text_size', value: 'caption' })
  expect(
    (await bar.find({ type: 'Text', text: /^Weekly$/ }))?.props.size,
  ).toBe('caption')

  await pane.input({ key: 'text-label_weekly', text: '  7 days ' })
  expect(await bar.find({ type: 'Text', text: /^7 days$/ })).toBeDefined()
  await pane.input({ key: 'text-label_weekly', text: '' })
  expect(await bar.find({ type: 'Text', text: /^Weekly$/ })).toBeDefined()

  await pane.press({ key: 'section-Icons' })
  await pane.input({ key: 'text-icon_agent', text: '🤖' })
  expect(
    await bar.find({ type: 'Text', text: /^🤖 Researcher 1$/ }),
  ).toBeDefined()
  await pane.press({ key: 'toggle-show_icons' })
  expect(await bar.find({ type: 'Text', text: /^Researcher 1$/ })).toBeDefined()
  expect(await bar.find({ type: 'Text', text: /^\/work$/ })).toBeDefined()
  await pane.unmount()
  await bar.unmount()
})

test('Everything has an icon on every row, on every surface', async ($, on) => {
  const { world, clock } = engine(on, {
    prefs: { show_icons: false },
    [`day:${dayKey(NOW)}:a`]: { turns: 1, tokens: 1_000, costUsd: 1 },
  })
  world.copy = REPO
  world.agents = [agent(1, 'running')]
  await $.session.start(START)
  await clock.settle()
  const callAny = $.tool.call as unknown as (input: {
    tool: string
  }) => Promise<unknown>
  await callAny({ tool: 'Edit' })
  await $.turn.complete(TURN)
  await $.turn.start({ text: 'go', turnId: 't2' })
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const ICONS =
    /📁|🌿|⏳|💬|🧠|🕔|📅|⚡|🏁|🧩|📜|🔧|📊|💻/

  // Balanced and Minimal leave icons as they were: here, off.
  for (const preset of ['Balanced', 'Minimal']) {
    await pane.press({ key: `preset-${preset}` })
    const bar = await $.ui.mount({ ...BUSY, surface: 'desktop' })
    expect(await bar.find({ type: 'Text', text: ICONS })).toBe(undefined)
    await bar.unmount()
  }

  await pane.press({ key: 'preset-Everything' })
  for (const surface of SURFACES) {
    const bar = await $.ui.mount({ ...BUSY, surface })
    for (const text of [
      /^📁 \/work$/,
      /^🌿 main/,
      /^💬 session/,
      /^🧠 Context$/,
      /^🕔 5-hour$/,
      /^📅 Weekly$/,
      /^⚡ Working/,
      /^🏁 Last turn/,
      /^🧩 Context est\./,
      /^📜 Recent: /,
      /^🔧 Most used: Edit 1/,
      /^📊 Today: /,
      /^💻 CPU$/,
      /^⏳ Researcher 1$/,
    ]) {
      expect(await bar.find({ type: 'Text', text })).toBeDefined()
    }
    await bar.unmount()
  }

  // Each can be changed, all can be off, and Balanced is as it was before.
  await pane.press({ key: 'section-Icons' })
  await pane.input({ key: 'text-icon_cpu', text: '🚀' })
  const bar = await $.ui.mount({ ...BUSY, surface: 'desktop' })
  expect(await bar.find({ type: 'Text', text: /^🚀 CPU$/ })).toBeDefined()
  await pane.press({ key: 'toggle-show_icons' })
  expect(await bar.find({ type: 'Text', text: ICONS })).toBe(undefined)
  await pane.press({ key: 'toggle-show_icons' })
  await pane.press({ key: 'preset-Balanced' })
  expect(await bar.find({ type: 'Text', text: /^📁 \/work$/ })).toBeDefined()
  expect(await bar.find({ type: 'Text', text: /🧠|📅|🏁|💬/ })).toBe(undefined)
  await bar.unmount()
  await pane.unmount()
})

test('the folder keeps its room beside every button', async ($, on) => {
  engine(on)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'preset-Everything' })
  for (const surface of SURFACES) {
    const bar = await $.ui.mount({ ...BAND, surface })
    const place = await bar.find({ type: 'Box', key: 'place' })
    expect(place?.props.width).toBe(24)
    expect(place?.props.flexGrow).toBe(1)
    expect(
      (await bar.find({ type: 'Box', key: 'facts' }))?.props.flexWrap,
    ).toBe('wrap')
    expect(await bar.find({ type: 'Text', text: /^📁 \/work$/ })).toBeDefined()
    await bar.unmount()
  }
  await pane.unmount()
})

test('an agent keeps its task beside every detail, on every surface', async ($, on) => {
  const { world } = engine(on)
  world.agents = [
    {
      ...agent(1, 'running'),
      cost: { usd: 0.12 },
      tokenSamples: [0, 4_000, 9_000, 9_500, 21_000, 30_000],
    },
  ]
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'preset-Everything' })
  for (const surface of SURFACES) {
    const bar = await $.ui.mount({ ...BAND, surface })
    expect(
      (await bar.find({ type: 'Box', key: 'row-a1' }))?.props.flexWrap,
    ).toBe('wrap')
    const task = await bar.find({ type: 'Box', key: 'task-a1' })
    expect(task?.props.width).toBe(24)
    expect(task?.props.flexGrow).toBe(1)
    expect(
      await bar.find({ type: 'Text', text: /^⏳ Researcher 1$/ }),
    ).toBeDefined()
    // The whole line, the token graph included: it wraps and is never cut.
    const details = await bar.find({
      type: 'Text',
      text: /^general-purpose · 2m 5s · 12k tokens · ▃▄▁█▆ · haiku-5-5 · est\. \$0\.12 · started by main session$/,
    })
    expect(details).toBeDefined()
    expect(details?.props.wrap).toBe(undefined)
    await bar.unmount()
  }
  await pane.unmount()
})

test('what is not in use stays hidden, in Everything too', async ($, on) => {
  const { world, clock } = engine(on)
  world.isPcBroken = true
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'preset-Everything' })
  await $.session.start(START)
  await clock.settle()
  for (const surface of SURFACES) {
    const bar = await $.ui.mount({ ...BAND, surface })
    expect(
      await bar.find({
        type: 'Text',
        text: /⏳|🌿|⚡|🏁|📜|💻|Agents|Git|Working|Last turn|Recent|Most used|GPU|RAM|est\. full/,
      }),
    ).toBe(undefined)
    await bar.unmount()
  }
  await pane.unmount()
})

test('no preset starts a sound, and nothing plays unless asked', async ($, on) => {
  const { world, clock } = engine(on)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (const preset of ['Everything', 'Balanced', 'Minimal', 'Everything']) {
    await pane.press({ key: `preset-${preset}` })
  }
  await $.session.start(START)
  world.agents = [agent(1, 'running')]
  await clock.advance(5_000)
  world.agents = [agent(1, 'completed')]
  await clock.advance(5_000)
  await $.session.measure(measure(95))
  await $.turn.complete(TURN)
  await clock.settle()
  expect(world.noises).toEqual([])
  expect(world.notices).toEqual([])
  await pane.unmount()
})

test('each event shows its own notification, named for its project', async ($, on) => {
  const { world, clock } = engine(on, {
    ...saved('notify_turn', 'notify_agent', 'notify_limit'),
    projects: { '/work': { name: 'My project' } },
  })
  await $.session.start(START)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'preset-Everything' })
  await $.turn.complete(TURN)
  await clock.settle()

  // What an agent is named is only ever shown: it is never in a command.
  const odd = {
    ...agent(1, 'running'),
    description: "'; calc.exe; '" + '🎬'.repeat(200),
  }
  world.agents = [odd]
  await clock.advance(5_000)
  world.agents = [{ ...odd, status: 'completed' }]
  await clock.advance(5_000)
  await $.session.measure(measure(76))
  await $.session.measure(measure(80))
  await clock.settle()

  expect(world.notices.length).toBe(3)
  expect(world.notices[0]).toEqual({
    USAGE_BAR_TITLE: 'Usage bar · My project',
    USAGE_BAR_NOTICE: 'Claude finished',
  })
  expect(world.notices[1]?.USAGE_BAR_NOTICE).toMatch(
    /^Agent finished: '; calc\.exe; '/,
  )
  expect(world.notices[1]?.USAGE_BAR_NOTICE?.length).toBe(200)
  expect(world.notices[2]?.USAGE_BAR_NOTICE).toBe('5-hour limit 76 percent used')
  expect(world.noticeCommands.size).toBe(1)
  expect([...world.noticeCommands][0]).not.toContain('calc')
  expect(world.noises).toEqual([])
  await pane.unmount()
})

test('Minimal keeps the choices, but its limit alerts are off', async ($, on) => {
  const { world, clock } = engine(
    on,
    saved('notify_turn', 'notify_limit', 'sound_limit'),
  )
  await $.session.start(START)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'preset-Minimal' })
  await $.session.measure(measure(95))
  await $.turn.complete(TURN)
  await clock.settle()
  expect(world.notices.map(one => one.USAGE_BAR_NOTICE)).toEqual([
    'Claude finished',
  ])
  expect(world.noises).toEqual([])

  // Back with the alerts, with nothing chosen again.
  await pane.press({ key: 'preset-Balanced' })
  await $.session.measure(measure(95))
  await clock.settle()
  expect(world.notices.length).toBe(2)
  expect(world.noises.length).toBe(1)
  await pane.unmount()
})

test('a notification takes the folder name, and never holds up a sound', async ($, on) => {
  const { world, clock } = engine(on, saved('notify_turn', 'sound_turn'))
  world.cwd = 'D:\\Projects\\Demo Project'
  let close = () => {}
  world.duringNotice = () =>
    new Promise<void>(resolve => {
      close = resolve
    })
  await $.session.start(START)
  await $.turn.complete(TURN)
  await clock.settle()
  expect(world.notices[0]?.USAGE_BAR_TITLE).toBe('Usage bar · Demo Project')
  expect(world.noises.length).toBe(1)

  // While one is up, the next waits its turn; its sound does not.
  await $.turn.complete(TURN)
  await clock.settle()
  expect(world.notices.length).toBe(1)
  expect(world.noises.length).toBe(2)
  world.duringNotice = undefined
  close()
  await clock.settle()
  expect(world.notices.length).toBe(2)
})

test('stopped turns, agents\' turns and unwatched sessions show nothing', async ($, on) => {
  const { world, clock } = engine(on, saved('notify_turn'))
  await $.session.start(START)
  await $.turn.complete({ ...TURN, agentId: 'a1' })
  await $.turn.complete({
    answer: '',
    durationMs: 1_000,
    isAborted: true,
    reason: 'aborted',
    turnId: 't1',
  })
  world.surfaces = []
  await $.turn.complete(TURN)
  await clock.settle()
  expect(world.notices).toEqual([])
})

test('the notification test shows one, and says if it cannot', async ($, on) => {
  const { world } = engine(on)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Notify' })
  await pane.press({ key: 'try-notice' })
  expect(world.notices.map(one => one.USAGE_BAR_NOTICE)).toEqual([
    'This is a test.',
  ])
  expect(world.toasts).toEqual([])
  world.isNoticeBroken = true
  await pane.press({ key: 'try-notice' })
  expect(world.toasts).toEqual(['Windows could not show the notification'])
  await pane.unmount()
})

test('a preset leaves chosen sounds on', async ($, on) => {
  const { world, clock } = engine(on, saved('sound_turn'))
  await $.session.start(START)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'preset-Minimal' })
  await $.turn.complete(TURN)
  await clock.settle()
  expect(world.noises.length).toBe(1)
  await pane.unmount()
})

test('each event plays its own sound and words, with the voice and volume', async ($, on) => {
  const { world, clock } = engine(on, {
    prefs: {
      sound_turn: true,
      speak_agent: true,
      sound_limit: true,
      speak_limit: true,
      voice: 'Microsoft Zira Desktop',
      speech_volume: 50,
    },
  })
  await $.session.start(START)
  await $.turn.complete(TURN)
  await clock.settle()
  expect(world.noises[0]?.USAGE_BAR_SOUND).toMatch(/sounds\/chime\.wav$/)
  expect(world.noises[0]?.USAGE_BAR_WORDS).toBe('')

  // Text an agent is named with is only ever spoken: it is never in a command.
  const odd = { ...agent(1, 'running'), description: "'; calc.exe; '" }
  world.agents = [odd]
  await clock.advance(5_000)
  world.agents = [{ ...odd, status: 'failed' }]
  await clock.advance(5_000)
  expect(world.noises[1]).toEqual({
    USAGE_BAR_SOUND: '',
    USAGE_BAR_WORDS: "Agent failed: '; calc.exe; '",
    USAGE_BAR_VOICE: 'Microsoft Zira Desktop',
    USAGE_BAR_VOLUME: '50',
  })

  await $.session.measure(measure(76))
  await $.session.measure(measure(80))
  await clock.settle()
  expect(world.noises.length).toBe(3)
  expect(world.noises[2]?.USAGE_BAR_SOUND).toMatch(/chime/)
  expect(world.noises[2]?.USAGE_BAR_WORDS).toBe('5-hour limit 76 percent used')

  expect(world.noiseCommands.size).toBe(1)
  expect([...world.noiseCommands][0]).not.toContain('calc')
})

test('stopped turns, agents\' turns and unwatched sessions are quiet', async ($, on) => {
  const { world, clock } = engine(on, saved('sound_turn', 'speak_turn'))
  await $.session.start(START)
  await $.turn.complete({ ...TURN, agentId: 'a1' })
  await $.turn.complete({
    answer: '',
    durationMs: 1_000,
    isAborted: true,
    reason: 'aborted',
    turnId: 't1',
  })
  world.surfaces = []
  await $.turn.complete(TURN)
  await clock.settle()
  expect(world.noises).toEqual([])

  world.surfaces = ['desktop']
  await $.turn.complete({
    answer: '',
    durationMs: 1_000,
    isAborted: false,
    reason: 'error',
    turnId: 't2',
  })
  await clock.settle()
  expect(world.noises.map(one => one.USAGE_BAR_WORDS)).toEqual([
    'Claude stopped early',
  ])
})

test('the sound tests play with every sound off, and say if they cannot', async ($, on) => {
  const { world } = engine(on)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Sounds' })
  await pane.press({ key: 'try-sound' })
  await pane.press({ key: 'try-speech' })
  expect(world.noises.map(one => one.USAGE_BAR_WORDS)).toEqual([
    '',
    'Claude finished',
  ])
  expect(world.toasts).toEqual([])
  world.isNoiseBroken = true
  await pane.press({ key: 'try-sound' })
  expect(world.toasts).toEqual(['Windows could not play it'])
  await pane.unmount()
})

test('prompts are saved, changed, used and deleted, on every surface', async ($, on) => {
  const { world, store } = engine(on)
  await $.session.start(START)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Prompts' })
  await pane.input({ key: 'new-prompt-0', text: '   ' })
  expect(store.has('prompts')).toBe(false)

  // The first one shows its button without another setting.
  await pane.input({
    key: 'new-prompt-0',
    text: 'Check the script\nthen list every problem',
  })
  const id = `p-${NOW}`
  for (const surface of SURFACES) {
    const bar = await $.ui.mount({ ...BAND, surface })
    expect((await bar.find({ key: `use-${id}` }))?.text).toContain(
      'Check the script then li',
    )
    await bar.unmount()
  }
  await pane.input({ key: `prompt-name-${id}`, text: 'Check' })
  await pane.input({ key: `prompt-text-${id}`, text: 'Line one\nLine two' })
  await pane.input({ key: `prompt-text-${id}`, text: '' })

  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await bar.find({ key: `use-${id}` }))?.text).toContain('Check')
  await bar.press({ key: `use-${id}` })
  // At the cursor, whole, and never sent.
  expect(world.filled).toEqual(['insert: Line one\nLine two'])
  expect(world.copied).toEqual([])

  // Where the box will not take it, it is copied, and says so.
  world.fill = 'refused'
  await bar.press({ key: `use-${id}` })
  expect(world.copied).toEqual(['Line one\nLine two'])
  world.fill = 'filled'
  await pane.select({ key: 'choice-prompt_action', value: 'copy' })
  await bar.press({ key: `use-${id}` })
  expect(world.filled.length).toBe(1)
  expect(world.copied.length).toBe(2)
  expect(world.toasts).toEqual([
    'Prompt copied. Paste it with Ctrl+V',
    'Prompt copied. Paste it with Ctrl+V',
  ])

  // Kept by a restart and by Reset, and deleted only when confirmed.
  await pane.press({ key: 'reset-settings' })
  await $.session.start(START)
  expect(JSON.parse(store.get('prompts') ?? '')).toEqual([
    { id, name: 'Check', text: 'Line one\nLine two' },
  ])
  expect(await bar.find({ key: `use-${id}` })).toBe(undefined)
  await pane.press({ key: 'toggle-button_prompts' })
  expect(await bar.find({ key: `use-${id}` })).toBeDefined()
  await pane.press({ key: `delete-${id}` })
  await pane.press({ key: `keep-${id}` })
  expect(await bar.find({ key: `use-${id}` })).toBeDefined()
  await pane.press({ key: `delete-${id}` })
  await pane.press({ key: `confirm-delete-${id}` })
  expect(await bar.find({ key: `use-${id}` })).toBe(undefined)
  expect(JSON.parse(store.get('prompts') ?? '')).toEqual([])
  await bar.unmount()
  await pane.unmount()
})

test('damaged prompts are dropped, the rest kept, and eight is the most', async ($, on) => {
  const good = (n: number) => ({ id: `p-${n}`, name: `N${n}`, text: `T${n}` })
  const { world, store } = engine(on, {
    ...saved('button_prompts'),
    prompts: [
      null,
      { id: 'BAD ID', name: 'x', text: 'x' },
      { id: 'p-9', name: 'x' },
      good(1),
      good(1),
      ...[2, 3, 4, 5, 6, 7].map(good),
    ],
  })
  await $.session.start(START)
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await bar.find({ key: 'use-p-7' })).toBeDefined()
  expect(await bar.find({ key: 'use-p-9' })).toBe(undefined)

  // Another session's prompt, saved since, is kept, and fills the last place.
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Prompts' })
  store.set('prompts', JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8].map(good)))
  await pane.input({ key: 'new-prompt-7', text: 'One too many' })
  expect(world.toasts).toEqual(['You can save up to 8 prompts'])
  expect(JSON.parse(store.get('prompts') ?? '').length).toBe(8)
  expect(await bar.find({ key: 'use-p-8' })).toBeDefined()
  expect(await pane.find({ key: 'new-prompt-8' })).toBe(undefined)
  await pane.unmount()
  await bar.unmount()
})

const PC_ALL = {
  pc_bars: true,
  show_cpu: true,
  show_gpu: true,
  show_gpu_memory: true,
  show_gpu_temp: true,
  show_ram: true,
  show_disk: true,
}

const fillOf = async (
  bar: { find: (query: { type: 'Svg'; key?: string }) => Promise<unknown> },
  ui: { findAll: (query: { type: 'Svg' }) => Promise<{ props: Record<string, unknown> }[]> },
  label: string,
) => {
  const all = await ui.findAll({ type: 'Svg' })
  const one = all.find(each => String(each.props.alt).startsWith(`${label}:`))
  return /fill="(#[0-9a-f]{6})"\/><\/svg>$/.exec(String(one?.props.source))?.[1]
}

test('every PC reading is a bar, in its own colors, on every surface', async ($, on) => {
  const { world, clock } = engine(on, { prefs: { ...PC_ALL, theme: 'violet' } })
  world.cwd = 'D:\\Projects'
  world.cpu = 37
  world.gpuLine = '55, 6144, 8192, 72'
  await $.session.start(START)
  await clock.settle()

  for (const surface of SURFACES) {
    const bar = await $.ui.mount({ ...BAND, surface })
    for (const text of [
      /^💻 CPU$|^CPU$/,
      /^37%$/,
      /^GPU$/,
      /^55%$/,
      /^GPU memory$/,
      /^6\.0 \/ 8\.0 GB$/,
      /^GPU temp$/,
      /^72°C$/,
      /^RAM$/,
      /^22 \/ 31 GB$/,
      /^Disk D:$/,
      /^151 GB free$/,
    ]) {
      expect(await bar.find({ type: 'Text', text })).toBeDefined()
    }
    await bar.unmount()
  }

  // Green under 50, yellow to 70, red from 70; the Claude bars keep their theme.
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await fillOf(ui, ui, 'CPU')).toBe('#3b9150')
  expect(await fillOf(ui, ui, 'GPU')).toBe('#e0a800')
  expect(await fillOf(ui, ui, 'RAM')).toBe('#e0a800')
  expect(await fillOf(ui, ui, 'GPU temp')).toBe('#e5484d')
  expect(await fillOf(ui, ui, 'Disk D:')).toBe('#e5484d')
  expect(await fillOf(ui, ui, 'Context')).toBe('#8b5cf6')

  // Each color and level is the person's to choose.
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-PC' })
  await pane.select({ key: 'choice-pc_color_normal', value: 'blue' })
  await pane.select({ key: 'choice-pc_color_warn', value: 'orange' })
  await pane.press({ key: 'more-pc_warn' })
  await pane.press({ key: 'more-pc_warn' })
  expect(await fillOf(ui, ui, 'CPU')).toBe('#2f7de1')
  expect(await fillOf(ui, ui, 'GPU')).toBe('#2f7de1')
  expect(await fillOf(ui, ui, 'RAM')).toBe('#ea7317')
  // Yellow never goes past red.
  for (let i = 0; i < 12; i++) await pane.press({ key: 'more-pc_warn' })
  expect(await pane.find({ type: 'Text', text: /^70%$/ })).toBeDefined()
  await pane.unmount()
  await ui.unmount()
})

test('one beep at 50, two at 60, and again only after a real drop', async ($, on) => {
  const { world, clock } = engine(on, saved('beep_cpu', 'beep_gpu'))
  world.cpu = 10
  world.gpuLine = '10, 2048, 8192, 40'
  await $.session.start(START)
  await clock.settle()
  const at = async (cpu: number) => {
    world.cpu = cpu
    await clock.advance(70_000)
  }

  await at(55)
  expect(world.beeps).toEqual([1])
  await at(58)
  await at(52)
  expect(world.beeps).toEqual([1])
  await at(65)
  expect(world.beeps).toEqual([1, 2])
  // Just under the level is not leaving it.
  await at(57)
  await at(61)
  expect(world.beeps).toEqual([1, 2])
  // Well under it is; the next rise beeps again.
  await at(54)
  await at(62)
  expect(world.beeps).toEqual([1, 2, 2])
  await at(20)
  await at(90)
  expect(world.beeps).toEqual([1, 2, 2, 2])

  // GPU has its own.
  world.gpuLine = '51, 2048, 8192, 40'
  await clock.advance(70_000)
  expect(world.beeps).toEqual([1, 2, 2, 2, 1])
  expect([...world.beepSounds].every(one => one.endsWith('sounds/beep.wav'))).toBe(
    true,
  )
  expect(world.noises).toEqual([])
})

test('beeps are off by default, and no preset turns them on', async ($, on) => {
  const { world, clock } = engine(on)
  world.cpu = 95
  world.gpuLine = '95, 8000, 8192, 90'
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (const preset of ['Everything', 'Minimal', 'Balanced', 'Everything']) {
    await pane.press({ key: `preset-${preset}` })
  }
  await $.session.start(START)
  await clock.advance(120_000)
  expect(world.beeps).toEqual([])
  await pane.unmount()
})

test('levels and readings to beep for are the person\'s to choose', async ($, on) => {
  const { world, clock } = engine(on, {
    prefs: { beep_ram: true, beep_once: 60, beep_twice: 65 },
  })
  await $.session.start(START)
  await clock.settle()
  // RAM is about 70% used: over both levels at once, so two beeps.
  expect(world.beeps).toEqual([2])

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Sounds' })
  for (let i = 0; i < 12; i++) await pane.press({ key: 'less-beep_twice' })
  expect(await pane.find({ type: 'Text', text: /^60%$/ })).toBeDefined()
  for (let i = 0; i < 12; i++) await pane.press({ key: 'more-beep_once' })
  expect(
    (await pane.findAll({ type: 'Text', text: /^60%$/ })).length,
  ).toBe(2)
  await pane.unmount()
})

test('one beep is shared by every open session', async ($, on) => {
  const { world, clock, store } = engine(on, saved('beep_cpu'))
  world.cpu = 10
  await $.session.start(START)
  await clock.settle()
  // Another session beeped for this level a moment ago.
  store.set('lastBeeps', JSON.stringify({ cpu: { count: 1, at: NOW } }))
  world.cpu = 55
  await clock.advance(70_000)
  expect(world.beeps).toEqual([])
  // A higher level is news.
  world.cpu = 65
  await clock.advance(70_000)
  expect(world.beeps).toEqual([2])
})

test('a session nobody is looking at stays quiet', async ($, on) => {
  const { world, clock } = engine(on, saved('beep_cpu'))
  world.surfaces = []
  world.cpu = 99
  await $.session.start(START)
  await clock.advance(70_000)
  expect(world.beeps).toEqual([])
})

test('the PC is read as often as chosen, and readings are shared', async ($, on) => {
  const { world, clock, store } = engine(on, {
    prefs: { show_gpu: true, pc_check_seconds: 60 },
  })
  await $.session.start(START)
  await clock.settle()
  const first = world.pcRuns.length
  expect(first).toBe(1)
  await clock.advance(55_000)
  expect(world.pcRuns.length).toBe(1)
  await clock.advance(10_000)
  expect(world.pcRuns.length).toBe(2)

  // Another session's fresh reading is used as it is.
  store.set(
    'pcGpu',
    JSON.stringify({
      at: NOW + 120_000,
      value: { use: 88, memoryUsed: 1024, memoryTotal: 8192, temperature: 50 },
    }),
  )
  await clock.advance(60_000)
  expect(world.pcRuns.length).toBe(2)
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await bar.find({ type: 'Text', text: /^88%$/ })).toBeDefined()
  await bar.unmount()
})

test('Compact view checks only what can beep', async ($, on) => {
  const { world, clock } = engine(on, {
    isCompact: true,
    prefs: { show_gpu: true, show_ram: true },
  })
  await $.session.start(START)
  await clock.advance(120_000)
  expect(world.pcRuns).toEqual([])

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Sounds' })
  await pane.press({ key: 'toggle-beep_cpu' })
  await clock.advance(20_000)
  // Only Windows, for the CPU: nothing for the GPU, which cannot beep.
  expect(world.pcRuns.length).toBeGreaterThan(0)
  expect(world.pcRuns.every(argv => argv[0] === 'powershell.exe')).toBe(true)
  await pane.unmount()
})

test('the beep test plays two, and says if it cannot', async ($, on) => {
  const { world } = engine(on)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Sounds' })
  await pane.press({ key: 'try-beep' })
  expect(world.beeps).toEqual([2])
  expect(world.toasts).toEqual([])
  world.isBeepBroken = true
  await pane.press({ key: 'try-beep' })
  expect(world.toasts).toEqual(['Windows could not play it'])
  await pane.unmount()
})

test('CPU is asked of Windows only when it is wanted', async ($, on) => {
  const { world, clock } = engine(on, saved('show_ram'))
  world.cwd = 'C:\\work'
  await $.session.start(START)
  await clock.settle()
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await bar.find({ type: 'Text', text: /^CPU$/ })).toBe(undefined)
  expect(await bar.find({ type: 'Text', text: /^RAM$/ })).toBeDefined()
  await bar.unmount()
})

test('every PC reading has its own icon, on every surface', async ($, on) => {
  const { world, clock } = engine(on, {
    prefs: { ...PC_ALL, show_row_icons: true, disk_mode: 'all' },
  })
  world.cwd = 'D:\\Projects'
  await $.session.start(START)
  await clock.settle()
  for (const surface of SURFACES) {
    const bar = await $.ui.mount({ ...BAND, surface })
    for (const text of [
      /^💻 CPU$/,
      /^🎮 GPU$/,
      /^💾 GPU memory$/,
      /^🌡️ GPU temp$/,
      /^🧮 RAM$/,
      /^💽 Disk C:$/,
      /^💽 Disk D:$/,
      /^💽 Disk E:$/,
    ]) {
      expect(await bar.find({ type: 'Text', text })).toBeDefined()
    }
    await bar.unmount()
  }

  // Each can be changed; with row icons off, none shows.
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Icons' })
  await pane.input({ key: 'text-icon_disk', text: '🗄️' })
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await bar.find({ type: 'Text', text: /^🗄️ Disk E:$/ })).toBeDefined()
  await pane.press({ key: 'toggle-show_row_icons' })
  expect(await bar.find({ type: 'Text', text: /^GPU$/ })).toBeDefined()
  expect(
    await bar.find({ type: 'Text', text: /💻|🎮|💾|🌡️|🧮|💽|🗄️/ }),
  ).toBe(undefined)
  await bar.unmount()
  await pane.unmount()
})

test('disks: the project\'s drive, all of them, or the ones chosen', async ($, on) => {
  const { world, clock, store } = engine(on, saved('show_disk'))
  world.cwd = 'D:\\Projects'
  await $.session.start(START)
  await clock.settle()
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const disks = async () =>
    (await bar.findAll({ type: 'Text', text: /^Disk [A-Z]:$/ })).map(
      one => one.text,
    )

  // As before: the drive this project is on.
  expect(await disks()).toEqual(['Disk D:'])
  expect(await bar.find({ type: 'Text', text: /^151 GB free$/ })).toBeDefined()

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-PC' })
  await pane.select({ key: 'choice-disk_mode', value: 'all' })
  expect(await disks()).toEqual(['Disk C:', 'Disk D:', 'Disk E:'])
  expect(await bar.find({ type: 'Text', text: /^1677 GB free$/ })).toBeDefined()

  // Chosen: it starts from the project's drive, and is never left with none.
  await pane.select({ key: 'choice-disk_mode', value: 'chosen' })
  expect(await disks()).toEqual(['Disk D:'])
  expect((await pane.find({ key: 'drive-D' }))?.text).toContain('On')
  expect((await pane.find({ key: 'drive-C' }))?.text).toContain('Off')
  expect(await pane.find({ type: 'Text', text: /^E: 1863 GB$/ })).toBeDefined()
  await pane.press({ key: 'drive-E' })
  await pane.press({ key: 'drive-C' })
  expect(await disks()).toEqual(['Disk C:', 'Disk D:', 'Disk E:'])
  await pane.press({ key: 'drive-D' })
  await pane.press({ key: 'drive-C' })
  expect(await disks()).toEqual(['Disk E:'])
  await pane.press({ key: 'drive-E' })
  expect(await disks()).toEqual(['Disk E:'])
  expect(JSON.parse(store.get('prefs') ?? '{}').disk_list).toBe('E')

  // A drive this PC does not have is simply not shown.
  store.set(
    'prefs',
    JSON.stringify({ show_disk: true, disk_mode: 'chosen', disk_list: 'Z,e,E,9' }),
  )
  await $.session.start(START)
  expect(await disks()).toEqual(['Disk E:'])

  // In words too.
  await pane.press({ key: 'toggle-pc_bars' })
  expect(
    await bar.find({ type: 'Text', text: /^💻 E: 1677 of 1863 GB free$|^E: 1677 of 1863 GB free$/ }),
  ).toBeDefined()
  await pane.unmount()
  await bar.unmount()
})

test('the drive list waits for a reading, and ignores an older version\'s', async ($, on) => {
  const { world, clock, store } = engine(on, {
    prefs: { disk_mode: 'chosen' },
    // What 0.8.0 shared: one drive, in the old shape.
    pcSystem: {
      at: NOW,
      value: {
        ramUsed: 1,
        ramTotal: 2,
        drive: 'C',
        diskFree: 1,
        diskTotal: 2,
      },
    },
  })
  await $.session.start(START)
  await clock.settle()
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-PC' })
  expect(
    await pane.find({ type: 'Text', text: /^Turn on Disk space to find/ }),
  ).toBeDefined()
  await pane.press({ key: 'toggle-show_disk' })
  await clock.settle()
  // Read anew, not taken from the old shape.
  expect(world.pcRuns.length).toBeGreaterThan(0)
  expect(await pane.find({ key: 'drive-E' })).toBeDefined()
  expect(JSON.parse(store.get('pcSystem') ?? '{}').value.disks.length).toBe(3)
  await pane.unmount()
})

test('a PC with no fixed drive ready shows no disk, and the rest', async ($, on) => {
  const { world, clock } = engine(on, saved('show_disk', 'show_ram'))
  world.drives = ''
  await $.session.start(START)
  await clock.settle()
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await bar.find({ type: 'Text', text: /^Disk/ })).toBe(undefined)
  expect(await bar.find({ type: 'Text', text: /^RAM$/ })).toBeDefined()
  await bar.unmount()
})

test('rows move, stop at the ends, and stay after a restart', async ($, on) => {
  engine(on)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Rows' })
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const first = async () => {
    const all = await bar.findAll({ type: 'Text' })
    return all[0]?.text
  }
  expect(await first()).toMatch(/\/work/)
  await pane.press({ key: 'up-header' })
  expect(await first()).toMatch(/\/work/)
  await pane.press({ key: 'down-header' })
  expect(await first()).toBe('Context')
  await $.session.start(START)
  expect(await first()).toBe('Context')
  await pane.unmount()
  await bar.unmount()
})

test('exact times, short paths and model names', async ($, on) => {
  const { world } = engine(on, {
    prefs: {
      reset_time: 'exact',
      folder_path: 'short',
      model_names: 'full',
    },
  })
  world.cwd = 'C:\\Users\\me\\Projects\\Desk'
  world.agents = [agent(1, 'running')]
  await $.session.start(START)
  await $.turn.complete(TURN)
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await bar.find({ type: 'Text', text: /…\\Projects\\Desk$/ }),
  ).toBeDefined()
  expect(
    await bar.find({ type: 'Text', text: /claude-haiku-5-5/ }),
  ).toBeDefined()
  expect(
    await bar.find({
      type: 'Text',
      text: `resets ${exactTime(Date.parse('2026-01-01T13:32:00Z'), NOW)}`,
    }),
  ).toBeDefined()
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.select({ key: 'choice-model_names', value: 'short' })
  expect(await bar.find({ type: 'Text', text: /on opus-5-5/ })).toBeDefined()
  await pane.unmount()
  await bar.unmount()
})

test('each item can be hidden by itself', async ($, on) => {
  const { world, clock } = engine(on)
  world.copy = REPO
  world.status = CHANGES
  world.agents = [agent(1, 'running')]
  await $.session.start(START)
  await clock.settle()
  await $.turn.complete(TURN)
  await $.turn.start({ text: 'go', turnId: 't2' })
  const bar = await $.ui.mount({ ...BUSY, surface: 'desktop' })
  const idle = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })

  const items: [string, string, RegExp][] = [
    ['Rows', 'show_folder', /\/work/],
    ['Rows', 'show_session_time', /session <1m/],
    ['Rows', 'show_prompts', /1 prompt/],
    ['Rows', 'show_cost', /est\. \$0\.30/],
    ['Rows', 'show_context', /^Context$/],
    ['Rows', 'show_five_hour', /^5-hour$/],
    ['Rows', 'show_weekly', /^Weekly$/],
    ['Rows', 'show_resets', /resets in/],
    ['Rows', 'show_turn_length', /2m 33s/],
    ['Rows', 'show_turn_model', /claude-opus-5-5/],
    ['Rows', 'show_cache', /cache 93%/],
    ['Rows', 'show_last_turn', /Last turn/],
    ['Work', 'show_timer', /Working \d+s/],
    ['Work', 'show_tool_count', /0 tools used/],
    ['Work', 'show_activity', /Working/],
    ['Git', 'show_branch', /main/],
    ['Git', 'show_files', /3 files/],
    ['Git', 'show_lines', /\+120 −35/],
    ['Agents', 'show_agent_type', /general-purpose/],
    ['Agents', 'show_agent_time', /2m 5s/],
    ['Agents', 'show_agent_tokens', /12k tokens/],
    ['Agents', 'show_agent_model', /haiku-5-5/],
    ['Agents', 'show_agents', /Researcher 1/],
  ]
  for (const [name, key, text] of items) {
    await pane.press({ key: `section-${name}` })
    expect(await bar.find({ type: 'Text', text })).toBeDefined()
    await pane.press({ key: `toggle-${key}` })
    expect(await bar.find({ type: 'Text', text })).toBe(undefined)
    await pane.press({ key: `toggle-${key}` })
  }
  await pane.press({ key: 'section-Rows' })
  expect(await idle.find({ type: 'Text', text: /idle <1m/ })).toBeDefined()
  await pane.press({ key: 'toggle-show_idle' })
  expect(await idle.find({ type: 'Text', text: /idle/ })).toBe(undefined)
  await pane.unmount()
  await idle.unmount()
  await bar.unmount()
})

test('Compact view shows what is chosen', async ($, on) => {
  const { world, clock } = engine(on, { isCompact: true })
  world.copy = REPO
  await $.session.start(START)
  await clock.settle()
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Compact' })
  expect(await bar.find({ type: 'Text', text: /main|est\./ })).toBe(undefined)
  await pane.press({ key: 'toggle-compact_git' })
  await pane.press({ key: 'toggle-compact_cost' })
  await pane.press({ key: 'toggle-compact_weekly' })
  expect(await bar.find({ type: 'Text', text: /🌿 main/ })).toBeDefined()
  expect(await bar.find({ type: 'Text', text: /est\. \$0\.30/ })).toBeDefined()
  expect(await bar.find({ type: 'Text', text: /Weekly/ })).toBe(undefined)
  await pane.unmount()
  await bar.unmount()
})

test('turn cost, recent turns and tool totals, until a clear', async ($, on) => {
  const { world } = engine(
    on,
    saved('show_turn_cost', 'show_recent_turns', 'show_failed', 'show_top_tools'),
  )
  await $.session.start(START)
  await $.turn.start({ text: 'go', turnId: 't1' })
  const callAny = $.tool.call as unknown as (input: {
    tool: string
    agentId?: string
  }) => Promise<unknown>
  await callAny({ tool: 'mcp__server__do_thing' })
  await callAny({ tool: 'mcp__server__do_thing' })
  await callAny({ tool: 'Bash', agentId: 'a1' })
  world.isToolRefused = true
  await callAny({ tool: 'Edit' })
  world.cost = 0.75
  await $.turn.complete(TURN)

  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await bar.find({ type: 'Text', text: /opus-5-5 · est\. \$0\.45 · cache/ }),
  ).toBeDefined()
  expect(
    await bar.find({ type: 'Text', text: /^Recent: 2m 33s opus-5-5 93%$/ }),
  ).toBeDefined()
  expect(
    await bar.find({
      type: 'Text',
      text: /^Most used: do_thing 2, Edit 1 · 1 failed tool$/,
    }),
  ).toBeDefined()
  await bar.unmount()

  world.startedAt = NOW + 1_000
  const cleared = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await cleared.find({ type: 'Text', text: /Recent|Most used|1 failed/ }),
  ).toBe(undefined)
  await cleared.unmount()
})

test('the breakdown is the local estimate, and only when wanted', async ($, on) => {
  const { world, clock } = engine(on)
  await $.session.start(START)
  await $.turn.complete(TURN)
  await clock.settle()
  expect(world.details).toEqual([])

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Usage' })
  await pane.press({ key: 'toggle-show_breakdown' })
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await bar.find({
      type: 'Text',
      text: /^Context est\. · Messages 50k · Skills 2k$/,
    }),
  ).toBeDefined()
  expect(new Set(world.details)).toEqual(new Set(['summary']))
  await pane.unmount()
  await bar.unmount()
})

test('history adds up sessions, counts from when it is on, and is pruned', async ($, on) => {
  const today = dayKey(NOW)
  const { world, clock, store } = engine(on, {
    prefs: { show_today: true },
    [`day:${today}:other`]: { turns: 2, tokens: 900_000, costUsd: 1 },
    [`day:${today}:broken`]: { turns: 'x' },
    'day:2020-01-01:old': { turns: 9, tokens: 9, costUsd: 9 },
  })
  await $.session.start(START)
  // Off: this turn's cost and tokens are never counted.
  await $.turn.start({ text: 'go', turnId: 't1' })
  world.cost = 5
  await $.turn.complete(TURN)
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await bar.find({ type: 'Text', text: /Today/ })).toBe(undefined)

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Usage' })
  await pane.press({ key: 'toggle-keep_history' })
  expect(
    await bar.find({
      type: 'Text',
      text: /^Today: 2 turns · 900k tokens · est\. \$1\.00$/,
    }),
  ).toBeDefined()

  await $.turn.start({ text: 'go', turnId: 't2' })
  world.cost = 5.5
  await $.turn.complete({ ...TURN, turnId: 't2' })
  expect(
    await bar.find({
      type: 'Text',
      text: /^Today: 3 turns · 1M tokens · est\. \$1\.50$/,
    }),
  ).toBeDefined()

  await $.session.start(START)
  await clock.settle()
  expect(store.has('day:2020-01-01:old')).toBe(false)
  expect(store.has(`day:${today}:other`)).toBe(true)
  expect(store.has(`day:${today}:this-session`)).toBe(true)
  await pane.unmount()
  await bar.unmount()
})

test('budget and cache alerts show once each, and only when on', async ($, on) => {
  const { world } = engine(on)
  const spend = (usd: number) =>
    $.session.measure({
      context: { window: 400_000 },
      rateLimits: [],
      cost: { usd },
      changed: ['cost'],
    })
  const poor = {
    ...TURN,
    usage: {
      ...TURN.usage,
      cache_read_input_tokens: 10_000,
      cache_creation_input_tokens: 88_000,
    },
  }
  await spend(50)
  await $.turn.complete(TURN)
  await $.turn.complete(poor)
  expect(world.toasts).toEqual([])

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Alerts' })
  await pane.press({ key: 'toggle-alert_budget' })
  await pane.press({ key: 'toggle-alert_cache' })
  await spend(9)
  await spend(10)
  await spend(11)
  await $.turn.complete(TURN)
  await $.turn.complete(poor)
  await $.turn.complete(poor)
  expect(world.toasts).toEqual([
    'Session is at est. $10.00, over your $10 budget',
    'Cache dropped from 93% to 10%',
  ])
  await pane.unmount()
})

test('each limit alert can be off by itself', async ($, on) => {
  const { world } = engine(on, { prefs: { alert_five_hour: false } })
  await $.session.start(START)
  await $.session.measure(measure(95))
  expect(world.toasts).toEqual([])
})

test('agent extras, and finished agents for 30 seconds with an alert', async ($, on) => {
  const { world, clock } = engine(
    on,
    saved(
      'show_agent_cost',
      'show_agent_progress',
      'show_agent_graph',
      'show_agent_parent',
      'show_finished',
      'alert_agent',
    ),
  )
  const child: AgentInfo = {
    ...agent(2, 'running'),
    parentId: 'a1',
    label: 'Reading files\nmore',
    cost: { usd: 0.12 },
    tokenSamples: [0, 100, 300, 300],
  }
  // Ended before it was ever seen active: nothing to announce.
  world.agents = [agent(1, 'running'), child, agent(9, 'completed')]
  await $.session.start(START)
  await clock.advance(5_000)
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await bar.find({
      type: 'Text',
      text: /▅█▁ · haiku-5-5 · est\. \$0\.12 · started by Researcher 1$/,
    }),
  ).toBeDefined()
  expect(
    await bar.find({ type: 'Text', text: /started by main session$/ }),
  ).toBeDefined()
  expect(
    await bar.find({ type: 'Text', text: /^↳ Reading files$/ }),
  ).toBeDefined()

  world.agents = [agent(1, 'completed'), { ...child, status: 'failed' }]
  await clock.advance(5_000)
  expect(
    await bar.find({ type: 'Text', text: /^✅ Researcher 1$/ }),
  ).toBeDefined()
  expect(
    await bar.find({ type: 'Text', text: /^❌ Researcher 2$/ }),
  ).toBeDefined()
  expect(world.toasts).toEqual([
    '✅ Researcher 1 finished',
    '❌ Researcher 2 failed',
  ])
  await clock.advance(40_000)
  expect(await bar.find({ type: 'Text', text: /✅|❌/ })).toBe(undefined)
  expect(world.toasts.length).toBe(2)
  await bar.unmount()
})

test('unpublished commits and project names', async ($, on) => {
  const { world, clock, store } = engine(on, {
    ...saved('show_unpublished'),
    projects: { '/elsewhere': { name: 'Other' }, '/bad': 'x' },
  })
  world.copy = REPO
  world.status = { changes: [], unpublished: 2 }
  await $.session.start(START)
  await clock.settle()
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await bar.find({ type: 'Text', text: /^🌿 main · ↑2 unpublished$/ }),
  ).toBeDefined()

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-Git' })
  await pane.input({ key: 'project-name', text: 'My project' })
  await pane.input({ key: 'project-icon', text: '🎬' })
  await pane.input({ key: 'project-color', text: '#8b5cf6' })
  const named = await bar.find({ type: 'Text', text: /^🎬 My project$/ })
  expect(named?.props.color).toBe('#8b5cf6')
  // The other project is still there.
  expect(JSON.parse(store.get('projects') ?? '')).toEqual({
    '/elsewhere': { name: 'Other' },
    '/bad': {},
    '/work': { name: 'My project', icon: '🎬', color: '#8b5cf6' },
  })
  await pane.press({ key: 'clear-project' })
  expect(await bar.find({ type: 'Text', text: /^📁 \/work$/ })).toBeDefined()
  await pane.unmount()
  await bar.unmount()
})

test('PC checks run only when on and in the full view', async ($, on) => {
  const { world, clock } = engine(on)
  world.cwd = 'D:\\Projects'
  await $.session.start(START)
  await clock.advance(180_000)
  expect(world.pcRuns).toEqual([])

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.press({ key: 'section-PC' })
  // As words, the way it was before the bars.
  await pane.press({ key: 'toggle-pc_bars' })
  for (const key of ['gpu', 'gpu_memory', 'gpu_temp', 'ram', 'disk']) {
    await pane.press({ key: `toggle-show_${key}` })
  }
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(
    await bar.find({
      type: 'Text',
      text: /^GPU 12% · GPU memory 2\.0 \/ 8\.0 GB · GPU 48°C · RAM 22 \/ 31 GB · D: 151 of 951 GB free$/,
    }),
  ).toBeDefined()
  expect(
    world.pcRuns.some(argv => argv.join(' ').includes('GetDrives()')),
  ).toBe(true)
  // No part of the session's path goes in a command.
  expect(world.pcRuns.some(argv => argv.join(' ').includes('Projects'))).toBe(
    false,
  )

  await bar.press({ key: 'toggle-view' })
  const before = world.pcRuns.length
  await clock.advance(180_000)
  expect(world.pcRuns.length).toBe(before)
  await bar.press({ key: 'toggle-view' })
  expect(world.pcRuns.length).toBeGreaterThan(before)

  // A missing program only hides its part.
  world.isPcBroken = true
  await clock.advance(60_000)
  expect(await bar.find({ type: 'Text', text: /GPU|RAM/ })).toBe(undefined)
  expect(await bar.find({ type: 'Text', text: /^19%$/ })).toBeDefined()
  await pane.unmount()
  await bar.unmount()
})

test('Copy says whether it worked', async ($, on) => {
  const { world } = engine(on, saved('button_copy'))
  await $.session.start(START)
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await bar.press({ key: 'copy-path' })
  world.isCopyRefused = true
  await bar.press({ key: 'copy-path' })
  expect(world.copied).toEqual(['/work', '/work'])
  expect(world.toasts).toEqual([
    'Folder path copied',
    'The folder path could not be copied',
  ])
  await bar.unmount()
})

test('Stop asks first, and never stops a later turn', async ($, on) => {
  const { world } = engine(on, saved('button_stop'))
  await $.session.start(START)
  const idle = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await idle.find({ key: 'stop-turn' })).toBe(undefined)
  await idle.unmount()

  await $.turn.start({ text: 'go', turnId: 't1' })
  const bar = await $.ui.mount({ ...BUSY, surface: 'desktop' })
  await bar.press({ key: 'stop-turn' })
  expect(world.stopped).toEqual([])
  await bar.press({ key: 'cancel-stop' })
  expect(await bar.find({ key: 'confirm-stop' })).toBe(undefined)

  // Asked about one turn, the question is gone in the next.
  await bar.press({ key: 'stop-turn' })
  await $.turn.complete(TURN)
  await $.turn.start({ text: 'go', turnId: 't2' })
  expect(await bar.find({ key: 'confirm-stop' })).toBe(undefined)
  await bar.press({ key: 'stop-turn' })
  await bar.press({ key: 'confirm-stop' })
  expect(world.stopped).toEqual(['t2'])
  await bar.unmount()
})

test('the details panel shows every list, on every surface', async ($, on) => {
  const { world, clock } = engine(on, {
    ...saved('button_details', 'keep_history'),
    [`day:${dayKey(NOW - 9 * 86_400_000)}:a`]: {
      turns: 1,
      tokens: 100_000,
      costUsd: 0.5,
    },
    [`day:${dayKey(NOW)}:a`]: { turns: 4, tokens: 150_000, costUsd: 2 },
  })
  await $.session.start(START)
  await clock.settle()
  const callAny = $.tool.call as unknown as (input: {
    tool: string
  }) => Promise<unknown>
  await callAny({ tool: 'Edit' })
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await bar.press({ key: 'open-details' })
  expect(world.opened).toEqual(['usage-bar-details'])
  await bar.unmount()

  for (const surface of SURFACES) {
    const pane = await $.ui.mount({ ...DETAILS, surface })
    for (const text of [
      /^50k tokens$/,
      /Last 7 days: 150k, up 50% on the 7 before$/,
      /^150k · 4 turns · est\. \$2\.00$/,
      /^100k · 1 turn · est\. \$0\.50$/,
      /^Edit: 1$/,
    ]) {
      expect(await pane.find({ type: 'Text', text })).toBeDefined()
    }
    await pane.unmount()
  }

  // Kept up to date while open, and left alone once closed.
  const reads = world.details.length
  await $.turn.complete(TURN)
  await clock.settle()
  expect(world.details.length).toBe(reads + 1)
  const pane = await $.ui.mount({ ...DETAILS, surface: 'desktop' })
  expect(
    await pane.find({
      type: 'Text',
      text: /^2m 33s · opus-5-5 · cache 93% · <1m ago$/,
    }),
  ).toBeDefined()
  await pane.press({ key: 'close-details' })
  expect(world.closed).toEqual(['usage-bar-details'])
  await $.turn.complete(TURN)
  await clock.settle()
  expect(world.details.length).toBe(reads + 1)
  await pane.unmount()
})

test('/usage-bar works, and its answers never reach the model', async ($, on) => {
  const { world } = engine(on)
  await $.session.start(START)
  expect(world.commands).toEqual(['usage-bar'])
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const run = async (args: string) => {
    const ran = await $.command.run({
      command: 'usage-bar',
      args,
      origin: { kind: 'composer' },
      presentation: { isFullscreen: false, columns: 100 },
    })
    expect(ran.isTextDisplayOnly).toBe(true)
    expect(ran.context).toBe(undefined)
    return ran.text ?? ''
  }

  expect(await run('')).toBe('Usage bar settings opened.')
  expect(await run('details')).toBe('Usage details opened.')
  expect(world.opened).toEqual(['usage-bar-settings', 'usage-bar-details'])

  expect(await run('hide weekly')).toBe('Rows: Weekly limit is off.')
  expect(await bar.find({ type: 'Text', text: /^Weekly$/ })).toBe(undefined)
  expect(await run('SHOW show-weekly')).toBe('Rows: Weekly limit is on.')
  expect(await bar.find({ type: 'Text', text: /^Weekly$/ })).toBeDefined()
  expect(await run('hide nothing')).toMatch(/^No item called "nothing"/)

  await run('compact')
  expect(await bar.find({ type: 'Text', text: /76k/ })).toBe(undefined)
  await run('expand')
  expect(await bar.find({ type: 'Text', text: /76k/ })).toBeDefined()

  expect(await run('preset MINIMAL')).toBe('Minimal preset applied.')
  expect(await bar.find({ type: 'Text', text: /76k/ })).toBe(undefined)
  expect(await run('preset huge')).toMatch(/^No preset called "huge"/)
  expect(await run('reset')).toBe('Usage bar settings cleared.')
  expect(await bar.find({ type: 'Text', text: /76k/ })).toBeDefined()
  expect(await run('list')).toContain('weekly: Rows, Weekly limit')
  expect(await run('what')).toContain('/usage-bar details')
  await bar.unmount()
})

test('settings saved by the last version still apply', async ($, on) => {
  const { world } = engine(on, {
    prefs: { show_agents: false, warn_percent: 10, max_agents: 2 },
  })
  world.agents = [agent(1, 'running')]
  await $.session.start(START)
  const bar = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await bar.find({ type: 'Text', text: /Researcher/ })).toBe(undefined)
  expect(String((await bar.find({ type: 'Svg' }))?.props.source)).toContain(
    '#f5a524',
  )
  await bar.unmount()
})

test('a minimized panel draws no controls', async ($, on) => {
  engine(on)
  const pane = await $.ui.mount({
    ...PANE,
    props: { ...PANE.props, placement: 'widget' },
    surface: 'desktop',
  })
  expect(await pane.find({ type: 'Button' })).toBe(undefined)
  await pane.unmount()
})

test(
  'settings hide rows and move the levels',
  {
    options: {
      show_git: false,
      show_activity: false,
      show_last_turn: false,
      show_forecast: false,
      limit_alerts: false,
      max_agents: 1,
      context_warn_percent: 10,
    },
  },
  async ($, on) => {
    const { world, clock } = engine(on)
    world.copy = REPO
    world.status = CHANGES
    world.limits = [
      {
        kind: 'five_hour',
        percentUsed: 60,
        resetsAt: '2026-01-01T15:00:00Z',
      },
    ]
    world.agents = [agent(1, 'running'), agent(2, 'running')]
    await $.session.start(START)
    await $.turn.complete(TURN)
    await $.turn.start({ text: 'go', turnId: 't2' })
    await $.session.measure(measure(95))
    await clock.settle()

    const ui = await $.ui.mount({ ...BUSY, surface: 'desktop' })
    expect(
      await ui.find({
        type: 'Text',
        text: /🌿|Working|Last turn|est\. full|Researcher 2/,
      }),
    ).toBe(undefined)
    expect(await ui.find({ type: 'Text', text: /^\+1 more$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Context is 19%/ })).toBeDefined()
    expect(world.toasts).toEqual([])
    expect(world.gitRuns.length).toBe(0)
    await ui.unmount()
  },
)
