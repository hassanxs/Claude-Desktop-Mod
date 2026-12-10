import { atom, read, update } from 'claude-code'
import type {
  EngineInterface,
  PluginOptions,
  Register,
  RenderSurface,
  SessionRateLimit,
  Timer,
} from 'claude-code'

import type {
  AgentLog,
  Alerted,
  Day,
  Disk,
  Git,
  Gpu,
  LastTurn,
  Prefs,
  Project,
  Projects,
  Prompt,
  SavedLimits,
  System,
  Work,
} from '../types'
import {
  clamp,
  dayKey,
  dollars,
  duration,
  folderName,
  forecast,
  resets,
  runTime,
  shortModel,
  shortPath,
  spark,
  tokens,
  toolName,
} from './format'
import {
  CHOICES,
  cleanPrefs,
  cleanPrompts,
  cleanPromptText,
  cleanText,
  MAX_PROMPTS,
  moved,
  NUMBERS,
  PC_PALETTE,
  PRESETS,
  presetPrefs,
  ROWS,
  SECTIONS,
  settle,
  stepped,
  TEXTS,
  TOGGLES,
} from './settings'
import type { RowId, Settings } from './settings'


const SETTINGS_PANE = 'usage-bar-settings'
const DETAILS_PANE = 'usage-bar-details'

const LIMITS = [
  {
    kind: 'five_hour',
    name: '5-hour',
    label: 'label_five_hour',
    icon: 'icon_five_hour',
    show: 'show_five_hour',
    compact: 'compact_five_hour',
    alert: 'alert_five_hour',
    windowMs: 5 * 3_600_000,
  },
  {
    kind: 'seven_day',
    name: 'Weekly',
    label: 'label_weekly',
    icon: 'icon_weekly',
    show: 'show_weekly',
    compact: 'compact_weekly',
    alert: 'alert_weekly',
    windowMs: 7 * 86_400_000,
  },
] as const

// How long a finished agent stays on the bar.
const FINISHED_MS = 30_000
const ACTIVE = ['pending', 'running', 'waiting']
const ENDED = ['completed', 'failed', 'killed']

const PREFS_KEY = 'prefs'
const COMPACT_KEY = 'isCompact'
const PROJECTS_KEY = 'projects'
const PROMPTS_KEY = 'prompts'
// The engine has no limits until a process's first response, so the last ones
// are kept across restarts. Limits are the account's: any session's will do.
const LIMITS_KEY = 'lastLimits'
// One entry a session a day, so sessions never write over each other's.
const DAY_PREFIX = 'day:'
const HISTORY_DAYS = 14
const DAY_MS = 86_400_000
const GIT_TIMEOUT_MS = 5_000
const PC_TIMEOUT_MS = 10_000
const NOISE_TIMEOUT_MS = 30_000
// More than this many at once would go on long after what they are about.
const MAX_NOISES = 3
const MAX_SPOKEN = 120

// Bumped whenever the figures may have moved; the band redraws on each write.
const tick = atom({ plugin: 'usage-bar', key: 'tick' } as const, 0)
const isCompact = atom(
  { plugin: 'usage-bar', key: 'isCompact' } as const,
  false,
)
const isDetailsOpen = atom(
  { plugin: 'usage-bar', key: 'isDetailsOpen' } as const,
  false,
)
const section = atom(
  { plugin: 'usage-bar', key: 'section' } as const,
  'Look',
)
const confirmStop = atom(
  { plugin: 'usage-bar', key: 'confirmStop' } as const,
  null,
)
const savedPrompts = atom(
  { plugin: 'usage-bar', key: 'prompts' } as const,
  [],
  { shape: 'prompts-1' },
)
const confirmDelete = atom(
  { plugin: 'usage-bar', key: 'confirmDelete' } as const,
  null,
)
const costMark = atom(
  { plugin: 'usage-bar', key: 'costMark' } as const,
  null,
)
const budgetAlerted = atom(
  { plugin: 'usage-bar', key: 'budgetAlerted' } as const,
  false,
)

// Change a tag when its type's fields change: it declines an older value.
const lastTurn = atom(
  { plugin: 'usage-bar', key: 'lastTurn' } as const,
  null,
  { shape: 'last-turn-1' },
)
const recentTurns = atom(
  { plugin: 'usage-bar', key: 'recentTurns' } as const,
  [],
  { shape: 'recent-turns-1' },
)
const work = atom({ plugin: 'usage-bar', key: 'work' } as const, null, {
  shape: 'work-2',
})
const toolTotals = atom(
  { plugin: 'usage-bar', key: 'toolTotals' } as const,
  null,
  { shape: 'tool-totals-1' },
)
const git = atom({ plugin: 'usage-bar', key: 'git' } as const, null, {
  shape: 'git-2',
})
const agentLog = atom(
  { plugin: 'usage-bar', key: 'agentLog' } as const,
  {},
  { shape: 'agent-log-1' },
)
const projects = atom(
  { plugin: 'usage-bar', key: 'projects' } as const,
  {},
  { shape: 'projects-1' },
)
const days = atom({ plugin: 'usage-bar', key: 'days' } as const, [], {
  shape: 'days-1',
})
const gpu = atom({ plugin: 'usage-bar', key: 'gpu' } as const, null, {
  shape: 'gpu-1',
})
const system = atom(
  { plugin: 'usage-bar', key: 'system' } as const,
  null,
  { shape: 'system-2' },
)
const breakdown = atom(
  { plugin: 'usage-bar', key: 'breakdown' } as const,
  [],
  { shape: 'breakdown-1' },
)
const alerted = atom(
  { plugin: 'usage-bar', key: 'alerted' } as const,
  {},
  { shape: 'alerted-1' },
)
const prefs = atom({ plugin: 'usage-bar', key: 'prefs' } as const, {}, {
  shape: 'prefs-1',
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

async function redraw($: EngineInterface) {
  await update($, tick, n => n + 1)
}

async function currentSettings(
  $: EngineInterface,
  options: PluginOptions,
) {
  return settle(options, await read($, prefs))
}

async function loadChoices($: EngineInterface) {
  const small = await $.store.get(COMPACT_KEY).catch(() => undefined)
  await update($, isCompact, () => small === true)
  const chosen = await $.store.get(PREFS_KEY).catch(() => undefined)
  await update($, prefs, () => cleanPrefs(chosen))
  const named = await $.store.get(PROJECTS_KEY).catch(() => undefined)
  await update($, projects, () => cleanProjects(named))
  const kept = await $.store.get(PROMPTS_KEY).catch(() => undefined)
  await update($, savedPrompts, () => cleanPrompts(kept))
}

// Each change is made to the value as it is then, so quick presses all count.
async function changePrefs(
  $: EngineInterface,
  change: (before: Prefs) => Prefs,
) {
  await update($, prefs, change)
  try {
    await $.store.set(PREFS_KEY, await read($, prefs))
  } catch {
    $.ui.toast('Usage bar settings changed here, but could not be saved')
  }
}

async function setCompact($: EngineInterface, isSmall: boolean) {
  await update($, isCompact, () => isSmall)
  // Kept for the sessions that start after this one.
  await $.store.set(COMPACT_KEY, isSmall).catch(() => undefined)
}

const cleanProject = (value: unknown): Project => {
  const clean: Project = {}
  if (!isRecord(value)) return clean
  const name = cleanText(value.name, 'label')
  const icon = cleanText(value.icon, 'icon')
  const color = cleanText(value.color, 'color')
  if (name !== undefined) clean.name = name
  if (icon !== undefined) clean.icon = icon
  if (color !== undefined) clean.color = color
  return clean
}

const cleanProjects = (value: unknown): Projects =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).map(([path, one]) => [path, cleanProject(one)]),
      )
    : {}

// The other sessions' projects are read again first, so none is lost.
async function changeProject(
  $: EngineInterface,
  path: string,
  change: (before: Project) => Project,
) {
  try {
    const all = cleanProjects(await $.store.get(PROJECTS_KEY))
    const next = cleanProject(change(all[path] ?? {}))
    if (Object.keys(next).length === 0) delete all[path]
    else all[path] = next
    await $.store.set(PROJECTS_KEY, all)
    await update($, projects, () => all)
  } catch {
    $.ui.toast('The project could not be saved')
  }
}

// The other sessions' prompts are read again first, so none is lost.
async function changePrompts(
  $: EngineInterface,
  change: (before: Prompt[]) => Prompt[],
) {
  try {
    const next = cleanPrompts(
      change(cleanPrompts(await $.store.get(PROMPTS_KEY))),
    )
    await $.store.set(PROMPTS_KEY, next)
    await update($, savedPrompts, () => next)
    return true
  } catch {
    $.ui.toast('The prompt could not be saved')
    return false
  }
}

async function addPrompt($: EngineInterface, value: string) {
  const text = cleanPromptText(value)
  if (text === undefined) return
  const id = `p-${await $.clock.now()}`
  let wasFirst = false
  let wasFull = false
  const isSaved = await changePrompts($, before => {
    wasFirst = before.length === 0
    wasFull = before.length >= MAX_PROMPTS
    // It starts out named after its own first words.
    const name = cleanText(text, 'label') ?? 'Prompt'
    return wasFull ? before : [...before, { id, name, text }]
  })
  if (!isSaved) return
  if (wasFull) {
    $.ui.toast(`You can save up to ${MAX_PROMPTS} prompts`)
  } else if (wasFirst) {
    await changePrefs($, before => ({ ...before, button_prompts: true }))
  }
}

async function copyPrompt(
  $: EngineInterface,
  text: string,
  surface: RenderSurface,
) {
  const copied = await $.ui.copy({ text, surface }).catch(() => ({
    isCopied: false,
  }))
  $.ui.toast(
    copied.isCopied
      ? 'Prompt copied. Paste it with Ctrl+V'
      : 'The prompt could not be copied',
  )
}

// Put at the cursor, so nothing typed is lost. Never submitted.
async function choosePrompt(
  $: EngineInterface,
  options: PluginOptions,
  text: string,
  surface: RenderSurface,
) {
  const set = await currentSettings($, options)
  if (set.prompt_action === 'copy') return copyPrompt($, text, surface)
  const filled = await $.prompt.fill({ text, mode: 'insert' }).catch(() => undefined)
  if (filled?.isFilled === true) return
  // Unanswered, it may be in the box already: a copy as well would mislead.
  if (filled?.refusal === 'unanswered') {
    $.ui.toast('Check the message box: the prompt may already be there')
    return
  }
  return copyPrompt($, text, surface)
}

const NOISES = {
  turn: { sound: 'sound_turn', speech: 'speak_turn', notice: 'notify_turn' },
  agent: {
    sound: 'sound_agent',
    speech: 'speak_agent',
    notice: 'notify_agent',
  },
  limit: {
    sound: 'sound_limit',
    speech: 'speak_limit',
    notice: 'notify_limit',
  },
} as const

type Noise = { hasSound: boolean; words: string; beeps?: number }
const noises: Noise[] = []
const notices: string[] = []

// Windows plays both, as the app plays neither here. The command is fixed, and
// what it needs is passed beside it, so no text is ever run.
async function playNoise(
  $: EngineInterface,
  options: PluginOptions,
  noise: Noise,
): Promise<boolean> {
  if (noise.beeps !== undefined) return playBeeps($, noise.beeps)
  const set = await currentSettings($, options)
  const words = [...noise.words].slice(0, MAX_SPOKEN).join('')
  const ran = await $.process.run(
    [
      'powershell.exe',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "$ErrorActionPreference = 'Stop'; " +
        'if ($env:USAGE_BAR_SOUND) { ' +
        '(New-Object System.Media.SoundPlayer $env:USAGE_BAR_SOUND).PlaySync() }; ' +
        'if ($env:USAGE_BAR_WORDS) { ' +
        'Add-Type -AssemblyName System.Speech; ' +
        '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; ' +
        'if ($env:USAGE_BAR_VOICE) { ' +
        'try { $s.SelectVoice($env:USAGE_BAR_VOICE) } catch { } }; ' +
        '$s.Volume = [int]$env:USAGE_BAR_VOLUME; ' +
        '$s.Speak($env:USAGE_BAR_WORDS) }',
    ],
    {
      env: {
        USAGE_BAR_SOUND: noise.hasSound
          ? `${$.plugin.root}/sounds/chime.wav`
          : '',
        USAGE_BAR_WORDS: words,
        USAGE_BAR_VOICE: set.voice === 'default' ? '' : set.voice,
        USAGE_BAR_VOLUME: String(set.speech_volume),
      },
      timeoutMs: NOISE_TIMEOUT_MS,
    },
  )
  return ran.exitCode === 0
}

// The same fixed command each time: only the count passes beside it.
async function playBeeps($: EngineInterface, count: number): Promise<boolean> {
  const ran = await $.process.run(
    [
      'powershell.exe',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "$ErrorActionPreference = 'Stop'; " +
        '$p = New-Object System.Media.SoundPlayer $env:USAGE_BAR_BEEP; ' +
        '$p.Load(); ' +
        'for ($i = 0; $i -lt [int]$env:USAGE_BAR_BEEPS; $i++) { ' +
        '$p.PlaySync(); Start-Sleep -Milliseconds 120 }',
    ],
    {
      env: {
        USAGE_BAR_BEEP: `${$.plugin.root}/sounds/beep.wav`,
        USAGE_BAR_BEEPS: String(Math.max(1, Math.min(3, Math.round(count)))),
      },
      timeoutMs: NOISE_TIMEOUT_MS,
    },
  )
  return ran.exitCode === 0
}

// One after another, never over each other.
async function playNoises($: EngineInterface, options: PluginOptions) {
  if (busy.has('noise')) return
  busy.add('noise')
  try {
    for (let next = noises.shift(); next !== undefined; next = noises.shift()) {
      await playNoise($, options, next).catch(() => false)
    }
  } finally {
    busy.delete('noise')
  }
}

// Windows shows it, as the app has no way to here. Like the sounds, its words
// are passed beside a fixed command. Windows may drop it once the icon is gone.
async function showNotice(
  $: EngineInterface,
  words: string,
): Promise<boolean> {
  const cwd = await $.session.cwd()
  const place = (await read($, git))?.root ?? cwd
  const project = (await read($, projects))[place]?.name
  const title = `Usage bar · ${project ?? folderName(place)}`
  const ran = await $.process.run(
    [
      'powershell.exe',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "$ErrorActionPreference = 'Stop'; " +
        'Add-Type -AssemblyName System.Windows.Forms, System.Drawing; ' +
        '$n = New-Object System.Windows.Forms.NotifyIcon; ' +
        'try { $n.Icon = [System.Drawing.SystemIcons]::Information; ' +
        '$n.Visible = $true; ' +
        "$n.ShowBalloonTip(5000, $env:USAGE_BAR_TITLE, $env:USAGE_BAR_NOTICE, 'Info'); " +
        'Start-Sleep -Seconds 6 } finally { $n.Dispose() }',
    ],
    {
      env: {
        // Windows allows 63 and 255 UTF-16 units: an emoji can take several.
        USAGE_BAR_TITLE: title.slice(0, 60),
        USAGE_BAR_NOTICE: words.slice(0, 200),
      },
      timeoutMs: NOISE_TIMEOUT_MS,
    },
  )
  return ran.exitCode === 0
}

async function showNotices($: EngineInterface) {
  if (busy.has('notice')) return
  busy.add('notice')
  try {
    for (
      let next = notices.shift();
      next !== undefined;
      next = notices.shift()
    ) {
      await showNotice($, next).catch(() => false)
    }
  } finally {
    busy.delete('notice')
  }
}

async function tryNotice($: EngineInterface) {
  const isShown = await showNotice($, 'This is a test.').catch(() => false)
  if (!isShown) $.ui.toast('Windows could not show the notification')
}

async function announce(
  $: EngineInterface,
  options: PluginOptions,
  kind: keyof typeof NOISES,
  words: string,
) {
  const set = await currentSettings($, options)
  const hasSound = set[NOISES[kind].sound]
  const hasSpeech = set[NOISES[kind].speech]
  const hasNotice = set[NOISES[kind].notice]
  if (!hasSound && !hasSpeech && !hasNotice) return
  // A session nobody is looking at, like a background one, stays quiet.
  if ((await $.session.surfaces()).length === 0) return
  if (hasNotice && notices.length < MAX_NOISES) {
    notices.push(words)
    // Not waited for: one stays up for seconds, and must not hold up a sound.
    void showNotices($)
  }
  if ((!hasSound && !hasSpeech) || noises.length >= MAX_NOISES) return
  noises.push({ hasSound, words: hasSpeech ? words : '' })
  await playNoises($, options)
}

async function tryNoise(
  $: EngineInterface,
  options: PluginOptions,
  noise: Noise,
) {
  const isPlayed = await playNoise($, options, noise).catch(() => false)
  if (!isPlayed) $.ui.toast('Windows could not play it')
}

async function saveLimits(
  $: EngineInterface,
  limits: readonly SessionRateLimit[],
) {
  // An empty list is a process with no response yet, not a reading.
  if (limits.length === 0) return
  const saved: SavedLimits = {
    savedAt: await $.clock.now(),
    limits: limits.map(one => ({ ...one })),
  }
  // A failed save costs only the next restart's first figures.
  await $.store.set(LIMITS_KEY, saved).catch(() => undefined)
}

// The kept readings whose window is still the same one; none past its reset.
async function loadLimits(
  $: EngineInterface,
  now: number,
): Promise<SavedLimits | null> {
  const saved = await $.store.get(LIMITS_KEY).catch(() => undefined)
  if (!isRecord(saved)) return null
  const { savedAt, limits } = saved as Partial<SavedLimits>
  if (typeof savedAt !== 'number' || !Array.isArray(limits)) return null
  return {
    savedAt,
    limits: limits.filter(
      one =>
        typeof one?.kind === 'string' &&
        typeof one.percentUsed === 'number' &&
        typeof one.resetsAt === 'string' &&
        Date.parse(one.resetsAt) > now,
    ),
  }
}

// One alert a level for each limit, and again once it has dropped below it.
async function alertLimits(
  $: EngineInterface,
  options: PluginOptions,
  limits: readonly SessionRateLimit[],
) {
  const set = await currentSettings($, options)
  if (!set.limit_alerts) return
  const before = await read($, alerted)
  const after: Alerted = { ...before }
  for (const { kind, name, alert } of LIMITS) {
    const found = limits.find(one => one.kind === kind)
    if (found === undefined || !set[alert]) continue
    const percent = found.percentUsed
    const level =
      percent >= set.high_percent ? 2 : percent >= set.warn_percent ? 1 : 0
    if (level > (before[kind] ?? 0)) {
      const reset = resets(found.resetsAt, await $.clock.now())
      $.ui.toast(
        `${name} limit ${Math.round(percent)}% used` +
          (reset === '' ? '' : `, ${reset}`),
        { timeoutMs: 8_000 },
      )
      void announce(
        $,
        options,
        'limit',
        `${name} limit ${Math.round(percent)} percent used`,
      )
    }
    after[kind] = level
  }
  await update($, alerted, () => after)
}

// Once when the session's estimate reaches the budget; again if it is raised.
async function alertBudget(
  $: EngineInterface,
  options: PluginOptions,
  costUsd: number | undefined,
) {
  const set = await currentSettings($, options)
  if (!set.alert_budget || costUsd === undefined) return
  const isOver = costUsd >= set.budget_usd
  const wasOver = await read($, budgetAlerted)
  if (isOver && !wasOver) {
    $.ui.toast(
      `Session is at est. $${costUsd.toFixed(2)}, over your $${set.budget_usd} budget`,
      { timeoutMs: 8_000 },
    )
  }
  if (isOver !== wasOver) await update($, budgetAlerted, () => isOver)
}

// Paths as Windows or as everything else writes them, with `..` taken out.
const separatorOf = (path: string) => (path.includes('\\') ? '\\' : '/')
const isAbsolute = (path: string) => /^([a-z]:)?[\\/]/i.test(path)

const normalPath = (path: string): string => {
  const mark = separatorOf(path)
  const kept: string[] = []
  for (const part of path.split(/[\\/]+/)) {
    if (part === '..' && kept.length > 1) kept.pop()
    else if (part !== '.' && part !== '..') kept.push(part)
  }
  return kept.join(mark) || mark
}

const joinPath = (dir: string, name: string) =>
  isAbsolute(name)
    ? normalPath(name)
    : normalPath(`${dir}${separatorOf(dir)}${name}`)

const parentOf = (path: string) => {
  const parts = normalPath(path).split(/[\\/]+/)
  return parts.slice(0, -1).join(separatorOf(path)) || separatorOf(path)
}

// Whether `path` is `root` or a folder in it. Drive letters ignore case.
const isInside = (path: string, root: string) => {
  const fold = (one: string) => {
    const clean = normalPath(one).replace(/[\\/]+$/, '')
    return /^[a-z]:/i.test(clean) ? clean.toLowerCase() : clean
  }
  const inner = fold(path)
  const outer = fold(root)
  return inner === outer || inner.startsWith(`${outer}${separatorOf(outer)}`)
}

const branchOf = (head: string) =>
  /^ref:\s*refs\/heads\/(.+?)\s*$/m.exec(head)?.[1] ?? null

// Read from the `.git` folder's own files, from the session's folder up: no
// program runs for it. A worktree's `.git` file points to its own folder.
async function findRepo(
  $: EngineInterface,
  cwd: string,
): Promise<{ root: string; mainRoot: string; branch: string | null } | null> {
  const parts = normalPath(cwd).split(/[\\/]+/)
  const mark = separatorOf(cwd)
  for (let n = parts.length; n > 0; n--) {
    const dir = parts.slice(0, n).join(mark) || mark
    const dotGit = joinPath(dir, '.git')
    const head = await $.fs.read(joinPath(dotGit, 'HEAD')).catch(() => undefined)
    if (head !== undefined) return { root: dir, mainRoot: dir, branch: branchOf(head) }
    const link = await $.fs.read(dotGit).catch(() => undefined)
    const gitdir = /^gitdir:\s*(.+?)\s*$/m.exec(link ?? '')?.[1]
    if (gitdir === undefined) continue
    const own = joinPath(dir, gitdir)
    const ownHead = await $.fs.read(joinPath(own, 'HEAD')).catch(() => undefined)
    const common = (
      await $.fs.read(joinPath(own, 'commondir')).catch(() => undefined)
    )?.trim()
    return {
      root: dir,
      // The main copy's `.git` folder sits in the main copy.
      mainRoot: common ? parentOf(joinPath(own, common)) : dir,
      branch: ownHead === undefined ? null : branchOf(ownHead),
    }
  }
  return null
}

// The three read-only git commands, each written out whole with the same
// safe options: changed files, unpublished commits, and changed lines.
async function runGit(
  $: EngineInterface,
  cwd: string,
  kind: 'status' | 'unpublished' | 'diff',
): Promise<string | undefined> {
  const how = { cwd, timeoutMs: GIT_TIMEOUT_MS }
  const ran = await (
    kind === 'status'
      ? $.process.run(['git', '--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.untrackedCache=false', 'status', '--porcelain=v1', '-z', '--no-renames', '--ignore-submodules=all'], how)
      : kind === 'unpublished'
        ? $.process.run(['git', '--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.untrackedCache=false', 'rev-list', '--count', 'HEAD', '--not', '--remotes'], how)
        : $.process.run(['git', '--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.untrackedCache=false', 'diff', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', '--numstat', 'HEAD'], how)
  ).catch(() => undefined)
  return ran !== undefined && ran.exitCode === 0 && !ran.isStdoutTruncated
    ? ran.stdout
    : undefined
}

async function readGit(
  $: EngineInterface,
  needsStatus: boolean,
  needsLines: boolean,
  needsUnpublished: boolean,
): Promise<Git | null> {
  const cwd = await $.session.cwd()
  const repo = await findRepo($, cwd)
  if (repo === null) return null
  const found: Git = { branch: repo.branch, root: repo.mainRoot }
  if (!needsStatus) return found

  // Git runs only in the folder the session works in, which Claude Code has the
  // person trust first and runs Git in itself. A folder outside it gets none.
  if (!isInside(cwd, await $.session.root())) return found

  const status = await runGit($, cwd, 'status')
  if (status === undefined) return found
  found.files = status.split('\0').filter(one => one.length > 3).length

  if (needsUnpublished) {
    // Commits that no remote-tracking branch holds.
    const count = await runGit($, cwd, 'unpublished')
    if (count !== undefined && /^\d+\s*$/.test(count)) found.unpublished = Number(count)
  }

  if (!needsLines || found.files === 0) return found
  const diff = await runGit($, cwd, 'diff')
  if (diff !== undefined) {
    found.added = 0
    found.removed = 0
    for (const line of diff.split('\n')) {
      // A binary file's counts are `-`.
      const [added, removed] = line.split('\t')
      found.added += Number(added) || 0
      found.removed += Number(removed) || 0
    }
  }
  return found
}

// Checks under way, by name: a slow one is never started twice.
const busy = new Set<string>()

async function refreshGit(
  $: EngineInterface,
  options: PluginOptions,
) {
  const set = await currentSettings($, options)
  const needsStatus =
    set.show_git && (set.show_files || set.show_lines || set.show_unpublished)
  const isNeeded =
    needsStatus ||
    (set.show_git && set.show_branch) ||
    set.compact_git ||
    set.show_project
  if (!isNeeded || busy.has('git')) return
  busy.add('git')
  try {
    const found = await readGit(
      $,
      needsStatus,
      set.show_git && set.show_lines,
      set.show_git && set.show_unpublished,
    ).catch(() => null)
    // The module may be gone by now: a late reading is not worth an error.
    await update($, git, () => found).catch(() => undefined)
  } finally {
    busy.delete('git')
  }
}

const readNumbers = (line: string): number[] =>
  line.trim().split(',').map(Number)

const isWhole = (values: readonly number[], count: number) =>
  values.length === count && values.every(Number.isFinite)

async function readGpu($: EngineInterface): Promise<Gpu | null> {
  const ran = await $.process.run(
    [
      'nvidia-smi',
      '--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu',
      '--format=csv,noheader,nounits',
    ],
    { timeoutMs: PC_TIMEOUT_MS },
  )
  // The first GPU, where there are several.
  const values = readNumbers(ran.stdout.trim().split('\n')[0] ?? '')
  if (ran.exitCode !== 0 || !isWhole(values, 4)) return null
  const [use = 0, memoryUsed = 0, memoryTotal = 0, temperature = 0] = values
  return { use, memoryUsed, memoryTotal, temperature }
}

// Every fixed drive, so no part of the session's path goes in the command.
async function readSystem(
  $: EngineInterface,
  hasCpu: boolean,
): Promise<System | null> {
  const ran = await $.process.run(
    [
      'powershell.exe',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$o = Get-CimInstance Win32_OperatingSystem; ' +
        // The same in any Windows language, where counter names are not.
        '$c = -1; if ($env:USAGE_BAR_CPU) { $c = (Get-CimInstance ' +
        "Win32_PerfFormattedData_PerfOS_Processor -Filter 'Name=''_Total''')" +
        '.PercentProcessorTime }; ' +
        "'{0},{1},{2}' -f $o.TotalVisibleMemorySize, $o.FreePhysicalMemory, $c; " +
        '[IO.DriveInfo]::GetDrives() | Where-Object { ' +
        "$_.IsReady -and $_.DriveType -eq 'Fixed' } | ForEach-Object { " +
        "'{0},{1},{2}' -f $_.Name.Substring(0, 1), $_.TotalSize, $_.AvailableFreeSpace }",
    ],
    {
      env: { USAGE_BAR_CPU: hasCpu ? '1' : '' },
      timeoutMs: PC_TIMEOUT_MS,
    },
  )
  const [first = '', ...rest] = ran.stdout.trim().split(/\r?\n/)
  const values = readNumbers(first)
  if (ran.exitCode !== 0 || !isWhole(values, 3)) return null
  const [ramKb = 0, freeKb = 0, cpu = -1] = values
  const disks: Disk[] = []
  for (const line of rest) {
    const found = /^([A-Za-z]),(\d+),(\d+)$/.exec(line.trim())
    if (found === null) continue
    const [, drive = '', total = '0', free = '0'] = found
    if (Number(total) > 0) {
      disks.push({ drive: drive.toUpperCase(), total: Number(total), free: Number(free) })
    }
  }
  return {
    ramUsed: (ramKb - freeKb) * 1024,
    ramTotal: ramKb * 1024,
    disks,
    ...(cpu >= 0 ? { cpu: Math.min(100, cpu) } : {}),
  }
}

// What must be read: what is shown in the full view, and what may beep in any.
const pcNeeds = (set: Settings, isSmall: boolean) => {
  const isFull = !isSmall
  return {
    gpu:
      (isFull && (set.show_gpu || set.show_gpu_memory || set.show_gpu_temp)) ||
      set.beep_gpu ||
      set.beep_gpu_memory,
    system:
      (isFull && (set.show_cpu || set.show_ram || set.show_disk)) ||
      set.beep_cpu ||
      set.beep_ram,
    cpu: (isFull && set.show_cpu) || set.beep_cpu,
  }
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

// A reading another session saved: undefined where there is none to use.
const sharedGpu = (value: unknown): Gpu | null | undefined => {
  if (value === null) return null
  if (!isRecord(value)) return undefined
  const { use, memoryUsed, memoryTotal, temperature } = value
  return [use, memoryUsed, memoryTotal, temperature].every(isNumber)
    ? ({ use, memoryUsed, memoryTotal, temperature } as Gpu)
    : undefined
}

const sharedSystem = (value: unknown): System | null | undefined => {
  if (value === null) return null
  if (!isRecord(value)) return undefined
  const { ramUsed, ramTotal, disks, cpu } = value
  if (![ramUsed, ramTotal].every(isNumber)) return undefined
  if (cpu !== undefined && !isNumber(cpu)) return undefined
  // An older version's reading, of one drive, is no use: read anew.
  if (!Array.isArray(disks)) return undefined
  const kept: Disk[] = []
  for (const one of disks as unknown[]) {
    if (!isRecord(one)) return undefined
    const { drive, total, free } = one
    if (typeof drive !== 'string' || !/^[A-Z]$/.test(drive)) return undefined
    if (!isNumber(total) || !isNumber(free)) return undefined
    kept.push({ drive, total, free })
  }
  return {
    ramUsed,
    ramTotal,
    disks: kept,
    ...(cpu === undefined ? {} : { cpu }),
  } as System
}

// Open sessions read the same PC: one reading serves them all for a while.
async function freshShared(
  $: EngineInterface,
  key: string,
  now: number,
  maxAgeMs: number,
): Promise<unknown> {
  const saved = await $.store.get(key).catch(() => undefined)
  if (!isRecord(saved) || !isNumber(saved.at)) return undefined
  return now - saved.at < maxAgeMs && now >= saved.at ? saved.value : undefined
}

// Both programs only read, and neither runs while nothing needs them. Forced,
// a reading is taken here and now, as after a change of settings.
async function refreshPc(
  $: EngineInterface,
  options: PluginOptions,
  isForced = false,
) {
  const set = await currentSettings($, options)
  const need = pcNeeds(set, await read($, isCompact))
  const now = await $.clock.now()
  const maxAge = set.pc_check_seconds * 1000

  if (need.gpu && !busy.has('gpu')) {
    busy.add('gpu')
    try {
      const shared = isForced
        ? undefined
        : sharedGpu(await freshShared($, 'pcGpu', now, maxAge))
      const found =
        shared !== undefined ? shared : await readGpu($).catch(() => null)
      if (shared === undefined) {
        await $.store.set('pcGpu', { at: now, value: found }).catch(() => undefined)
      }
      await update($, gpu, () => found)
    } finally {
      busy.delete('gpu')
    }
  }

  if (need.system && !busy.has('system')) {
    busy.add('system')
    try {
      const saved = isForced
        ? undefined
        : sharedSystem(await freshShared($, 'pcSystem', now, maxAge))
      // One with no CPU when it is wanted will not do.
      const shared =
        saved === undefined ||
        (saved !== null && need.cpu && saved.cpu === undefined)
          ? undefined
          : saved
      const found =
        shared !== undefined
          ? shared
          : await readSystem($, need.cpu).catch(() => null)
      if (shared === undefined) {
        const value = { at: now, value: found }
        await $.store.set('pcSystem', value).catch(() => undefined)
      }
      await update($, system, () => found)
    } finally {
      busy.delete('system')
    }
  }

  await checkBeeps($, options)
}

const BEEPS = [
  { key: 'cpu', toggle: 'beep_cpu', name: 'CPU' },
  { key: 'gpu', toggle: 'beep_gpu', name: 'GPU' },
  { key: 'gpu_memory', toggle: 'beep_gpu_memory', name: 'GPU memory' },
  { key: 'ram', toggle: 'beep_ram', name: 'RAM' },
] as const
// A reading must drop this far below a level before it beeps for it again.
const REARM_POINTS = 5
// Another session that beeped for the same reading this recently speaks for all.
const BEEP_SHARE_MS = 60_000
const beepLevels: Record<string, number> = {}

const pcPercents = (card: Gpu | null, pc: System | null) => ({
  cpu: pc?.cpu,
  gpu: card?.use,
  gpu_memory:
    card !== null && card.memoryTotal > 0
      ? (card.memoryUsed / card.memoryTotal) * 100
      : undefined,
  ram: pc !== null && pc.ramTotal > 0 ? (pc.ramUsed / pc.ramTotal) * 100 : undefined,
})

async function checkBeeps($: EngineInterface, options: PluginOptions) {
  const set = await currentSettings($, options)
  const values = pcPercents(await read($, gpu), await read($, system))
  for (const { key, toggle } of BEEPS) {
    const value = values[key]
    if (!set[toggle] || value === undefined) {
      beepLevels[key] = 0
      continue
    }
    const before = beepLevels[key] ?? 0
    let level = value >= set.beep_twice ? 2 : value >= set.beep_once ? 1 : 0
    // Hovering just under a level is not leaving it.
    if (level < before) {
      const floor = before === 2 ? set.beep_twice : set.beep_once
      if (value > floor - REARM_POINTS) level = before
    }
    beepLevels[key] = level
    if (level > before) await beep($, options, key, level)
  }
}

async function beep(
  $: EngineInterface,
  options: PluginOptions,
  reading: string,
  count: number,
) {
  // A session nobody is looking at, like a background one, stays quiet.
  if ((await $.session.surfaces()).length === 0) return
  const now = await $.clock.now()
  const saved = await $.store.get('lastBeeps').catch(() => undefined)
  const all: Record<string, unknown> = isRecord(saved) ? { ...saved } : {}
  const last = all[reading]
  if (
    isRecord(last) &&
    last.count === count &&
    isNumber(last.at) &&
    now - last.at < BEEP_SHARE_MS &&
    now >= last.at
  ) {
    return
  }
  all[reading] = { count, at: now }
  await $.store.set('lastBeeps', all).catch(() => undefined)
  if (noises.length >= MAX_NOISES) return
  noises.push({ hasSound: false, words: '', beeps: count })
  await playNoises($, options)
}

// `summary` is estimated on this PC: the detailed count would send requests.
async function refreshBreakdown(
  $: EngineInterface,
  options: PluginOptions,
) {
  const set = await currentSettings($, options)
  if (!set.show_breakdown && !(await read($, isDetailsOpen))) return
  if (busy.has('breakdown')) return
  busy.add('breakdown')
  try {
    const { context } = await $.session.usage({ breakdown: 'summary' })
    const found = (context.breakdown?.categories ?? [])
      .filter(one => one.kind === 'used' && one.tokens > 0)
      .map(one => ({ name: one.name, tokens: one.tokens }))
      .sort((a, b) => b.tokens - a.tokens)
    await update($, breakdown, () => found)
  } catch {
    // The last one stands.
  } finally {
    busy.delete('breakdown')
  }
}

const isDay = (value: unknown): value is Omit<Day, 'date'> =>
  isRecord(value) &&
  [value.turns, value.tokens, value.costUsd].every(
    one => typeof one === 'number' && Number.isFinite(one) && one >= 0,
  )

// Every session's entries, added up by day, oldest first.
async function loadDays(
  $: EngineInterface,
  options: PluginOptions,
) {
  if (!(await currentSettings($, options)).keep_history) return
  try {
    const first = dayKey((await $.clock.now()) - (HISTORY_DAYS - 1) * DAY_MS)
    const keys = (await $.store.keys()).filter(
      key => key.startsWith(DAY_PREFIX) && (key.split(':')[1] ?? '') >= first,
    )
    const byDate = new Map<string, Day>()
    for (const key of keys) {
      const date = key.split(':')[1] ?? ''
      const one = await $.store.get(key)
      if (!isDay(one)) continue
      const sum = byDate.get(date) ?? { date, turns: 0, tokens: 0, costUsd: 0 }
      byDate.set(date, {
        date,
        turns: sum.turns + one.turns,
        tokens: sum.tokens + one.tokens,
        costUsd: sum.costUsd + one.costUsd,
      })
    }
    const found = [...byDate.values()].sort((a, b) =>
      a.date < b.date ? -1 : 1,
    )
    await update($, days, () => found)
  } catch {
    // The last totals stand.
  }
}

async function pruneDays($: EngineInterface) {
  try {
    const first = dayKey((await $.clock.now()) - (HISTORY_DAYS - 1) * DAY_MS)
    for (const key of await $.store.keys()) {
      if (key.startsWith(DAY_PREFIX) && (key.split(':')[1] ?? '') < first) {
        await $.store.delete(key)
      }
    }
  } catch {
    // Tried again at the next start.
  }
}

// What the session's estimate grew by since the last turn ended. The mark moves
// with history off too, so turning it on adds nothing from before.
async function costSinceMark($: EngineInterface, costUsd: number) {
  const mark = (await read($, costMark)) ?? costUsd
  await update($, costMark, () => costUsd)
  // `/clear` starts the estimate over.
  return costUsd >= mark ? costUsd - mark : costUsd
}

async function recordDay(
  $: EngineInterface,
  options: PluginOptions,
  costUsd: number | undefined,
  turnTokens: number,
) {
  const grown = costUsd === undefined ? 0 : await costSinceMark($, costUsd)
  if (!(await currentSettings($, options)).keep_history) return
  try {
    const date = dayKey(await $.clock.now())
    const key = `${DAY_PREFIX}${date}:${await $.session.id()}`
    const saved = await $.store.get(key)
    const before = isDay(saved) ? saved : { turns: 0, tokens: 0, costUsd: 0 }
    await $.store.set(key, {
      turns: before.turns + 1,
      tokens: before.tokens + turnTokens,
      costUsd: before.costUsd + grown,
    })
  } catch {
    // This turn is missing from the history; nothing else is.
  }
  await loadDays($, options)
}

// Starts over with the session, as `/clear` does.
async function countTool(
  $: EngineInterface,
  tool: string,
  hasFailed: boolean,
) {
  const { startedAt } = await $.session.usage()
  await update($, toolTotals, now => {
    const tools = now !== null && now.since === startedAt ? now.tools : {}
    const before = tools[tool] ?? { count: 0, failed: 0 }
    return {
      since: startedAt,
      tools: {
        ...tools,
        [tool]: {
          count: before.count + 1,
          failed: before.failed + (hasFailed ? 1 : 0),
        },
      },
    }
  })
}

async function alertCache(
  $: EngineInterface,
  options: PluginOptions,
  before: LastTurn | null,
  after: LastTurn,
) {
  const set = await currentSettings($, options)
  if (!set.alert_cache) return
  const { startedAt } = await $.session.usage()
  if (before === null || before.endedAt < startedAt) return
  if (before.cachePercent === undefined || after.cachePercent === undefined) {
    return
  }
  if (before.cachePercent - after.cachePercent >= set.cache_drop) {
    $.ui.toast(
      `Cache dropped from ${Math.round(before.cachePercent)}% to ${Math.round(after.cachePercent)}%`,
      { timeoutMs: 8_000 },
    )
  }
}

// Whether any agent is active, or was finished recently enough to show. Only an
// agent seen active counts as finished: the engine also lists older ones.
async function trackAgents(
  $: EngineInterface,
  options: PluginOptions,
): Promise<boolean> {
  const set = await currentSettings($, options)
  const isWatched =
    set.show_finished ||
    set.alert_agent ||
    set.sound_agent ||
    set.speak_agent ||
    set.notify_agent
  if (!isWatched && !set.show_agents) return false

  const list = await $.agent.list()
  const hasActive = list.some(one => ACTIVE.includes(one.status))
  if (!isWatched || busy.has('agents')) return hasActive
  busy.add('agents')
  try {
    const now = await $.clock.now()
    const before = await read($, agentLog)
    const after: AgentLog = {}
    for (const [id, one] of Object.entries(before)) {
      if (one.endedAt === undefined || now - one.endedAt < FINISHED_MS) {
        after[id] = one
      }
    }
    for (const { id, status, description, type } of list) {
      if (ACTIVE.includes(status)) {
        after[id] = { description, type }
        continue
      }
      const seen = after[id]
      if (seen === undefined || seen.endedAt !== undefined) continue
      if (!ENDED.includes(status)) continue
      const hasFailed = status !== 'completed'
      after[id] = { description, type, endedAt: now, hasFailed }
      const how =
        status === 'killed'
          ? 'was stopped'
          : hasFailed
            ? 'failed'
            : 'finished'
      void announce($, options, 'agent', `Agent ${how}: ${description}`)
      if (set.alert_agent) {
        $.ui.toast(
          `${hasFailed ? '❌' : '✅'} ${description} ${how}`,
          { timeoutMs: 8_000 },
        )
      }
    }
    // One the engine no longer lists ended unseen: there is no outcome to show.
    for (const id of Object.keys(after)) {
      const isGone = !list.some(one => one.id === id)
      if (isGone && after[id]?.endedAt === undefined) delete after[id]
    }
    await update($, agentLog, () => after)
    return (
      hasActive || Object.values(after).some(one => one.endedAt !== undefined)
    )
  } finally {
    busy.delete('agents')
  }
}

function openSettings($: EngineInterface) {
  return $.ui.open({ id: SETTINGS_PANE, title: 'Usage bar settings' })
}

async function openDetails(
  $: EngineInterface,
  options: PluginOptions,
) {
  await update($, isDetailsOpen, () => true)
  const opened = await $.ui.open({ id: DETAILS_PANE, title: 'Usage details' })
  await Promise.all([
    refreshBreakdown($, options),
    loadDays($, options),
  ])
  return opened
}

// After a change of settings: what was just turned on is read at once.
async function refreshAll(
  $: EngineInterface,
  options: PluginOptions,
) {
  await Promise.all([
    refreshGit($, options),
    refreshPc($, options, true),
    refreshBreakdown($, options),
    loadDays($, options),
  ])
}

const HELP = [
  '/usage-bar              open the settings panel',
  '/usage-bar details      open the details panel',
  '/usage-bar compact      switch to the small view',
  '/usage-bar expand       switch to the full view',
  '/usage-bar show <item>  turn an item on',
  '/usage-bar hide <item>  turn an item off',
  '/usage-bar preset <minimal|balanced|everything>',
  '/usage-bar reset        clear your settings',
  '/usage-bar list         list the items',
].join('\n')

// `weekly`, `show-weekly` and `Show weekly` all name `show_weekly`.
const findToggle = (name: string) => {
  const key = name.trim().toLowerCase().replace(/[\s-]+/g, '_')
  return TOGGLES.find(one => one.key === key || one.key === `show_${key}`)
}

async function runCommand(
  $: EngineInterface,
  options: PluginOptions,
  args: string,
): Promise<string> {
  const [verb = '', ...rest] = args.trim().split(/\s+/)
  const name = rest.join(' ')

  switch (verb.toLowerCase()) {
    case '':
    case 'settings':
      await openSettings($)
      return 'Usage bar settings opened.'
    case 'details':
      await openDetails($, options)
      return 'Usage details opened.'
    case 'compact':
      await setCompact($, true)
      return 'Usage bar is compact.'
    case 'expand':
      await setCompact($, false)
      return 'Usage bar is expanded.'
    case 'show':
    case 'hide': {
      const found = findToggle(name)
      if (found === undefined) {
        return `No item called "${name}". See /usage-bar list.`
      }
      const isOn = verb.toLowerCase() === 'show'
      await changePrefs($, before => ({ ...before, [found.key]: isOn }))
      await refreshAll($, options)
      return `${found.section}: ${found.label} is ${isOn ? 'on' : 'off'}.`
    }
    case 'preset': {
      const found = PRESETS.find(
        one => one.toLowerCase() === name.toLowerCase(),
      )
      if (found === undefined) {
        return `No preset called "${name}". Use minimal, balanced or everything.`
      }
      await changePrefs($, before => ({ ...before, ...presetPrefs(found) }))
      await refreshAll($, options)
      return `${found} preset applied.`
    }
    case 'reset':
      await changePrefs($, () => ({}))
      await refreshAll($, options)
      return 'Usage bar settings cleared.'
    case 'list':
      return TOGGLES.map(
        one =>
          `${one.key.replace(/^show_/, '').replace(/_/g, '-')}: ${one.section}, ${one.label}`,
      ).join('\n')
    default:
      return HELP
  }
}

const REFRESH_MS = 30_000
const GIT_MS = 60_000
// How often the PC timer looks whether a reading is due, by its setting.
const PC_TICK_MS = 5_000
const AGENTS_MS = 5_000
// An agent's status settles just after its turn event, so look again then.
const SETTLE_MS = 1_500
const RECENT_TURNS = 10
const GIB = 1024 ** 3

const gigabytes = (bytes: number) => (bytes / GIB).toFixed(0)

// The session's own drive, for "This project's drive".
const driveOf = (path: string) =>
  /^([a-z]):/i.exec(path)?.[1]?.toUpperCase() ?? 'C'

// What "Choose drives" shows before any is chosen: the session's own drive.
const chosenDrives = (set: Settings, cwd: string) =>
  set.disks.length > 0 ? set.disks : [driveOf(cwd)]

const shownDisks = (set: Settings, pc: System, cwd: string): Disk[] =>
  set.disk_mode === 'all'
    ? pc.disks
    : set.disk_mode === 'chosen'
      ? pc.disks.filter(one => chosenDrives(set, cwd).includes(one.drive))
      : pc.disks.filter(one => one.drive === driveOf(cwd))

type PcItem = {
  key: string
  icon: string
  label: string
  percent: number
  value?: string
  detail: string
}
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export const register: Register = (on, options) => {
  let turnTimer: Timer | undefined
  let hadAgents = false
  let lastPcCheck = 0

  on('session.start', async ($, e, next) => {
    const started = await next(e)

    // Without the command, the buttons still do it all.
    const command = {
      name: 'usage-bar',
      description: 'Change the usage bar, or open its settings or details',
      argumentHint: '[settings|details|compact|expand|show|hide|preset|list]',
      immediate: true as const,
    }
    await $.command.register(command).catch(() => undefined)
    await loadChoices($)
    // A reload mid-session may already have a reading to keep.
    await saveLimits($, (await $.session.usage()).rateLimits)

    // Keeps the session time and the reset countdowns moving.
    $.clock.every(REFRESH_MS, () => {
      void redraw($)
    })
    // Each looks at the settings first, and does nothing that is turned off.
    $.clock.every(GIT_MS, () => {
      void refreshGit($, options)
    })
    $.clock.every(PC_TICK_MS, () => {
      void (async () => {
        const now = await $.clock.now()
        const set = await currentSettings($, options)
        if (now - lastPcCheck < set.pc_check_seconds * 1000) return
        lastPcCheck = now
        await refreshPc($, options)
      })()
    })
    // Agents' times and tokens move while one is active, and once after.
    $.clock.every(AGENTS_MS, () => {
      void (async () => {
        const hasAgents = await trackAgents($, options)
        if (hasAgents || hadAgents) await redraw($)
        hadAgents = hasAgents
      })()
    })
    void (async () => {
      const set = await currentSettings($, options)
      if (set.keep_history) await pruneDays($)
      await refreshAll($, options)
    })()

    return started
  })

  // The answer is for the person alone: none of it goes in a request.
  on('command.run', { command: 'usage-bar' }, async ($, e) => ({
    text: await runCommand($, options, e.args),
    isTextDisplayOnly: true as const,
  }))

  on('ui.close', async ($, e, next) => {
    const closed = await next(e)
    if (e.id === DETAILS_PANE) await update($, isDetailsOpen, () => false)

    return closed
  })

  on('session.measure', async ($, e, next) => {
    await saveLimits($, e.rateLimits)
    await alertLimits($, options, e.rateLimits)
    await alertBudget($, options, e.cost?.usd)
    await redraw($)

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const entered = await next(e)
    await redraw($)

    return entered
  })

  on('turn.start', async ($, e, next) => {
    const started = await next(e)

    if (e.agentId !== undefined) {
      await trackAgents($, options)
      await redraw($)
      $.clock.after(SETTLE_MS, () => {
        void trackAgents($, options).then(() => redraw($))
      })
    } else {
      const costUsd = (await $.session.usage()).cost?.usd
      const begun: Work = {
        startedAt: await $.clock.now(),
        turnId: e.turnId,
        tools: 0,
        running: [],
        ...(costUsd === undefined ? {} : { costUsd }),
      }
      await update($, work, () => begun)
      await update($, confirmStop, () => null)
      if (costUsd !== undefined) {
        await update($, costMark, mark => mark ?? costUsd)
      }
      turnTimer?.cancel()
      turnTimer = $.clock.every(1_000, () => {
        void (async () => {
          const set = await currentSettings($, options)
          const isShown = set.show_timer || set.compact_activity
          if (set.show_activity && isShown) await redraw($)
        })()
      })
    }

    return started
  })

  // Only watches: the call goes on, and its result comes back, unchanged.
  // Counted while hidden too, so the row is right if it is shown mid-turn.
  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)

    const id = e.tool_use_id
    const tool = e.tool
    let hasFailed = true
    await update($, work, now =>
      now === null
        ? now
        : {
            ...now,
            tools: now.tools + 1,
            running: [...now.running, { id, tool }],
          },
    )
    try {
      const ran = await next(e)
      hasFailed = ran.isError === true || ran.deny !== undefined
      return ran
    } finally {
      await update($, work, now =>
        now === null
          ? now
          : { ...now, running: now.running.filter(one => one.id !== id) },
      )
      await countTool($, tool, hasFailed).catch(() => undefined)
    }
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)

    if (e.agentId === undefined) {
      turnTimer?.cancel()
      turnTimer = undefined
      const begun = await read($, work)
      await update($, work, () => null)
      await update($, confirmStop, () => null)

      const costUsd = (await $.session.usage()).cost?.usd
      const turn: LastTurn = {
        durationMs: e.durationMs,
        endedAt: await $.clock.now(),
      }
      let turnTokens = 0
      if (e.usage !== undefined) {
        const cached = e.usage.cache_read_input_tokens
        const input =
          e.usage.input_tokens + e.usage.cache_creation_input_tokens + cached
        turnTokens = input + e.usage.output_tokens
        turn.model = e.usage.model
        if (input > 0) turn.cachePercent = (cached / input) * 100
      }
      const before = begun?.costUsd
      if (costUsd !== undefined && before !== undefined && costUsd >= before) {
        turn.costUsd = costUsd - before
      }

      const last = await read($, lastTurn)
      await update($, lastTurn, () => turn)
      await update($, recentTurns, list =>
        [turn, ...list].slice(0, RECENT_TURNS),
      )
      await alertCache($, options, last, turn)
      await recordDay($, options, costUsd, turnTokens)
      // One the person stopped is no news to them.
      if (!e.isAborted) {
        void announce(
          $,
          options,
          'turn',
          e.reason === 'answer' ? 'Claude finished' : 'Claude stopped early',
        )
      }
      void refreshGit($, options)
      void refreshBreakdown($, options)
    } else {
      await trackAgents($, options)
    }

    await redraw($)
    $.clock.after(SETTLE_MS, () => {
      void trackAgents($, options).then(() => redraw($))
    })

    return done
  })

  on(
    'ui.render',
    { component: 'Pane', requestId: SETTINGS_PANE },
    async ($, e) => {
      const { Box, Button, Input, Select, Text } = $.ui.resolve(e)
      // Clicks may not reach a minimized pane, so it has no controls.
      if (e.props.placement === 'widget') {
        return <Text>⚙ Usage bar settings</Text>
      }
      const [kept, deleting] = await Promise.all([
        read($, savedPrompts),
        read($, confirmDelete),
      ])
      const [set, open, repo, named, cwd, found] = await Promise.all([
        currentSettings($, options),
        read($, section),
        read($, git),
        read($, projects),
        $.session.cwd(),
        read($, system),
      ])
      const place = repo?.root ?? cwd
      const project = named[place] ?? {}

      const line = (key: string, label: string, control: JSX.Element) => (
        <Box
          key={`row-${key}`}
          flexDirection="row"
          justifyContent="space-between"
          alignItems="center"
          columnGap={2}
        >
          <Box flexShrink={1} minWidth={0}>
            <Text>{label}</Text>
          </Box>
          {control}
        </Box>
      )

      return (
        <Box flexDirection="column" rowGap={1} padding={1}>
          <Text weight="semibold">Presets</Text>
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {PRESETS.map(preset => (
              <Button
                key={`preset-${preset}`}
                label={preset}
                onPress={async () => {
                  await changePrefs($, before => ({
                    ...before,
                    ...presetPrefs(preset),
                  }))
                  await refreshAll($, options)
                }}
              />
            ))}
          </Box>
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {SECTIONS.map(name => (
              <Button
                key={`section-${name}`}
                label={name}
                variant={name === open ? 'primary' : 'secondary'}
                onPress={() => update($, section, () => name)}
              />
            ))}
          </Box>
          <Text weight="semibold">
            {open === 'Compact' ? 'Shown in Compact view' : open}
          </Text>

          {TOGGLES.filter(one => one.section === open).map(({ key, label }) =>
            line(
              key,
              label,
              <Button
                key={`toggle-${key}`}
                label={set[key] ? 'On' : 'Off'}
                variant={set[key] ? 'primary' : 'secondary'}
                onPress={async () => {
                  await changePrefs($, before => ({
                    ...before,
                    [key]: !settle(options, before)[key],
                  }))
                  await refreshAll($, options)
                }}
              />,
            ),
          )}

          {NUMBERS.filter(one => one.section === open).map(row => {
            const step = (direction: 1 | -1) =>
              changePrefs($, before => ({
                ...before,
                [row.key]: stepped(
                  settle(options, before),
                  row.key,
                  direction,
                ),
              }))
            return line(
              row.key,
              row.label,
              <Box flexDirection="row" alignItems="center" columnGap={1}>
                <Button
                  key={`less-${row.key}`}
                  label="−"
                  onPress={() => step(-1)}
                />
                <Text tabular>{`${row.before}${set[row.key]}${row.after}`}</Text>
                <Button
                  key={`more-${row.key}`}
                  label="+"
                  onPress={() => step(1)}
                />
              </Box>,
            )
          })}

          {CHOICES.filter(one => one.section === open).map(row =>
            line(
              row.key,
              row.label,
              <Select
                key={`choice-${row.key}`}
                options={row.options}
                value={set[row.key]}
                onSelect={value =>
                  changePrefs($, before => ({ ...before, [row.key]: value }))
                }
              />,
            ),
          )}

          {TEXTS.filter(one => one.section === open).map(row => (
            <Input
              key={`text-${row.key}`}
              label={row.label}
              value={set[row.key]}
              placeholder={row.value}
              submitLabel="save"
              onSubmit={async value => {
                const clean = cleanText(value, row.kind)
                if (clean === undefined && value.trim() !== '') {
                  $.ui.toast('Use a color like #2f7de1')
                  return
                }
                await changePrefs($, before => {
                  const after = { ...before }
                  // Emptied, it goes back to what it was.
                  if (clean === undefined) delete after[row.key]
                  else after[row.key] = clean
                  if (row.kind === 'color' && clean !== undefined) {
                    after.theme = 'custom'
                  }
                  return after
                })
              }}
            />
          ))}

          {(open === 'Look' || open === 'Icons') && (
            <Text size="footnote" dimColor>
              Press Enter to save a text box. Empty it to go back to the default.
            </Text>
          )}

          {open === 'Rows' && <Text weight="semibold">Row order</Text>}
          {open === 'Rows' &&
            set.rows.map(id =>
              line(
                `order-${id}`,
                ROWS.find(one => one.id === id)?.label ?? id,
                <Box flexDirection="row" columnGap={1}>
                  {([-1, 1] as const).map(by => (
                    <Button
                      key={`${by < 0 ? 'up' : 'down'}-${id}`}
                      label={by < 0 ? '▲' : '▼'}
                      onPress={() =>
                        changePrefs($, before => ({
                          ...before,
                          row_order: moved(
                            settle(options, before).rows,
                            id,
                            by,
                          ).join(','),
                        }))
                      }
                    />
                  ))}
                </Box>,
              ),
            )}

          {open === 'Git' && set.show_project && (
            <Box flexDirection="column" rowGap={1}>
              <Text weight="semibold">This project</Text>
              <Text size="footnote" dimColor wrap="truncate-end">
                {place}
              </Text>
              {(
                [
                  { key: 'name', label: 'Name', kind: 'label' },
                  { key: 'icon', label: 'Icon', kind: 'icon' },
                  { key: 'color', label: 'Color, like #2f7de1', kind: 'color' },
                ] as const
              ).map(field => (
                <Input
                  key={`project-${field.key}`}
                  label={field.label}
                  value={project[field.key] ?? ''}
                  submitLabel="save"
                  onSubmit={async value => {
                    const clean = cleanText(value, field.kind)
                    if (clean === undefined && value.trim() !== '') {
                      $.ui.toast('Use a color like #2f7de1')
                      return
                    }
                    await changeProject($, place, before => {
                      const after = { ...before }
                      if (clean === undefined) delete after[field.key]
                      else after[field.key] = clean
                      return after
                    })
                  }}
                />
              ))}
              <Button
                key="clear-project"
                label="Clear this project"
                onPress={() => changeProject($, place, () => ({}))}
              />
            </Box>
          )}

          {open === 'Notify' && (
            <Box flexDirection="column" rowGap={1}>
              <Box flexDirection="row">
                <Button
                  key="try-notice"
                  label="Test notification"
                  onPress={() => tryNotice($)}
                />
              </Box>
              <Text size="footnote" dimColor>
                These need Windows, with Do Not Disturb off. Presets never change
                these settings. Turns you stop show nothing. For limits, that
                limit's alert must also be on, and Minimal turns it off. Each
                open session shows its own.
              </Text>
            </Box>
          )}

          {open === 'Sounds' && (
            <Box flexDirection="column" rowGap={1}>
              <Box flexDirection="row" flexWrap="wrap" gap={1}>
                <Button
                  key="try-sound"
                  label="Test sound"
                  onPress={() =>
                    tryNoise($, options, { hasSound: true, words: '' })
                  }
                />
                <Button
                  key="try-beep"
                  label="Test beeps"
                  onPress={() =>
                    tryNoise($, options, { hasSound: false, words: '', beeps: 2 })
                  }
                />
                <Button
                  key="try-speech"
                  label="Test speech"
                  onPress={() =>
                    tryNoise($, options, {
                      hasSound: false,
                      words: 'Claude finished',
                    })
                  }
                />
              </Box>
              <Text size="footnote" dimColor>
                These need Windows. Presets never change these settings. Turns
                you stop make no sound. For limits, that limit's alert must also
                be on, and Minimal turns it off. Each open session plays its own,
                but one beep is shared by them all. A reading beeps again only
                after it drops 5 points below that level.
              </Text>
            </Box>
          )}

          {open === 'Prompts' && (
            <Box flexDirection="column" rowGap={1}>
              {kept.map(one => (
                <Box key={`prompt-${one.id}`} flexDirection="column" rowGap={1}>
                  <Input
                    key={`prompt-name-${one.id}`}
                    label="Name"
                    value={one.name}
                    submitLabel="save"
                    onSubmit={async value => {
                      const name = cleanText(value, 'label')
                      if (name === undefined) return
                      await changePrompts($, before =>
                        before.map(each =>
                          each.id === one.id ? { ...each, name } : each,
                        ),
                      )
                    }}
                  />
                  <Input
                    key={`prompt-text-${one.id}`}
                    label="Prompt"
                    value={one.text}
                    rows={3}
                    submitLabel="save"
                    onSubmit={async value => {
                      const text = cleanPromptText(value)
                      if (text === undefined) return
                      await changePrompts($, before =>
                        before.map(each =>
                          each.id === one.id ? { ...each, text } : each,
                        ),
                      )
                    }}
                  />
                  {deleting !== one.id ? (
                    <Button
                      key={`delete-${one.id}`}
                      label="Delete"
                      onPress={() => update($, confirmDelete, () => one.id)}
                    />
                  ) : (
                    <Box flexDirection="row" alignItems="center" columnGap={1}>
                      <Text>Delete this prompt?</Text>
                      <Button
                        key={`confirm-delete-${one.id}`}
                        label="Yes, delete"
                        onPress={async () => {
                          await update($, confirmDelete, () => null)
                          await changePrompts($, before =>
                            before.filter(each => each.id !== one.id),
                          )
                        }}
                      />
                      <Button
                        key={`keep-${one.id}`}
                        label="Cancel"
                        onPress={() => update($, confirmDelete, () => null)}
                      />
                    </Box>
                  )}
                </Box>
              ))}
              {kept.length < MAX_PROMPTS && (
                <Input
                  key={`new-prompt-${kept.length}`}
                  label="New prompt"
                  placeholder="Type or paste a prompt, then press Enter"
                  value=""
                  rows={3}
                  submitLabel="add"
                  onSubmit={value => addPrompt($, value)}
                />
              )}
              <Text size="footnote" dimColor>
                {`Save up to ${MAX_PROMPTS}. Their buttons appear in the full view. A click never sends a prompt. Reset keeps them.`}
              </Text>
            </Box>
          )}

          {open === 'Usage' && (
            <Text size="footnote" dimColor>
              History keeps 14 days, and counts only sessions using this bar
              while it is on. Costs are estimates, not your bill.
            </Text>
          )}
          {open === 'PC' && set.disk_mode === 'chosen' && (
            <Box flexDirection="column" rowGap={1}>
              <Text weight="semibold">Drives to show</Text>
              {found === null || found.disks.length === 0 ? (
                <Text size="footnote" dimColor>
                  Turn on Disk space to find this PC's drives.
                </Text>
              ) : (
                found.disks.map(one => {
                  const isOn = chosenDrives(set, cwd).includes(one.drive)
                  return line(
                    `drive-${one.drive}`,
                    `${one.drive}: ${gigabytes(one.total)} GB`,
                    <Button
                      key={`drive-${one.drive}`}
                      label={isOn ? 'On' : 'Off'}
                      variant={isOn ? 'primary' : 'secondary'}
                      onPress={() =>
                        changePrefs($, before => {
                          const now = chosenDrives(settle(options, before), cwd)
                          const next = now.includes(one.drive)
                            ? now.filter(each => each !== one.drive)
                            : [...now, one.drive]
                          // None at all would read as "not chosen yet".
                          return next.length === 0
                            ? before
                            : { ...before, disk_list: next.join(',') }
                        })
                      }
                    />,
                  )
                })
              )}
              <Text size="footnote" dimColor>
                Each PC keeps its own choice of letters. A drive that is not
                there is left out.
              </Text>
            </Box>
          )}
          {open === 'PC' && (
            <Text size="footnote" dimColor>
              GPU items need an NVIDIA GPU. CPU, RAM and disks need Windows,
              which lists fixed drives, not USB or network ones.
              Compact view checks only what can beep. Open sessions share
              readings. These colors and levels are for PC bars, not Claude
              usage. Beeps are in Sounds.
            </Text>
          )}
          {open === 'Compact' && (
            <Text size="footnote" dimColor>
              Current work and agents also need to be on in their own sections.
            </Text>
          )}

          <Text size="footnote" dimColor>
            Changes save automatically and apply to new sessions too. Presets
            change what is shown, not colors, sizes, labels, levels, sounds,
            notifications or row order.
          </Text>
          <Box flexDirection="row" columnGap={2}>
            <Button
              key="reset-settings"
              label="Reset"
              onPress={async () => {
                await changePrefs($, () => ({}))
                await refreshAll($, options)
              }}
            />
            <Button
              key="close-settings"
              label="Done"
              onPress={() => $.ui.close({ id: SETTINGS_PANE })}
            />
          </Box>
        </Box>
      )
    },
  )

  on(
    'ui.render',
    { component: 'Pane', requestId: DETAILS_PANE },
    async ($, e) => {
      const { Box, Button, Text } = $.ui.resolve(e)
      if (e.props.placement === 'widget') return <Text>Usage details</Text>

      const [set, usage, now, parts, history, turns, totals] =
        await Promise.all([
          currentSettings($, options),
          $.session.usage(),
          $.clock.now(),
          read($, breakdown),
          read($, days),
          read($, recentTurns),
          read($, toolTotals),
        ])

      // One color, as each list is one series; every value is also in words.
      const bar = (fraction: number, label: string) => {
        const share = clamp(fraction * 100) / 100
        if (e.surface === 'terminal') {
          return (
            <Text color={set.colors.normal}>
              {'█'.repeat(Math.max(1, Math.round(share * 12)))}
            </Text>
          )
        }
        const { Svg } = $.ui.resolve(e)
        const width = Math.max(2, Math.round(share * 120))
        return (
          <Svg
            source={
              `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="8" viewBox="0 0 120 8">` +
              `<rect width="${width}" height="8" rx="${Math.min(4, width / 2)}" fill="${set.colors.normal}"/></svg>`
            }
            alt={label}
            width={120}
            height={8}
          />
        )
      }
      const item = (
        key: string,
        name: string,
        fraction: number,
        value: string,
      ) => (
        <Box key={key} flexDirection="column">
          <Box
            flexDirection="row"
            justifyContent="space-between"
            columnGap={2}
          >
            <Box flexShrink={1} minWidth={0}>
              <Text wrap="truncate-end">{name}</Text>
            </Box>
            <Text dimColor tabular>
              {value}
            </Text>
          </Box>
          {bar(fraction, `${name}: ${value}`)}
        </Box>
      )

      const topPart = Math.max(1, ...parts.map(one => one.tokens))
      const topDay = Math.max(1, ...history.map(one => one.tokens))
      const weekAgo = dayKey(now - 6 * 86_400_000)
      const sum = (list: typeof history) =>
        list.reduce((total, one) => total + one.tokens, 0)
      const thisWeek = sum(history.filter(one => one.date >= weekAgo))
      const weekBefore = sum(history.filter(one => one.date < weekAgo))
      const change =
        weekBefore === 0
          ? null
          : Math.round(((thisWeek - weekBefore) / weekBefore) * 100)
      const recent = turns.filter(one => one.endedAt >= usage.startedAt)
      const tools = Object.entries(
        totals !== null && totals.since === usage.startedAt ? totals.tools : {},
      ).sort(([, a], [, b]) => b.count - a.count)

      return (
        <Box flexDirection="column" rowGap={1} padding={1}>
          <Box
            flexDirection="row"
            justifyContent="space-between"
            alignItems="center"
          >
            <Text weight="semibold">Context (estimated)</Text>
            <Button
              key="refresh-details"
              label="Refresh"
              onPress={async () => {
                // A pane kept open through a restart is open all the same.
                await update($, isDetailsOpen, () => true)
                await refreshBreakdown($, options)
                await loadDays($, options)
              }}
            />
          </Box>
          {parts.length === 0 && <Text dimColor>No reading yet.</Text>}
          {parts.map(one =>
            item(
              `part-${one.name}`,
              one.name,
              one.tokens / topPart,
              `${tokens(one.tokens)} tokens`,
            ),
          )}

          <Text weight="semibold">Last 14 days</Text>
          {!set.keep_history && (
            <Box flexDirection="column" rowGap={1}>
              <Text dimColor>
                History is off. It starts counting when you turn it on.
              </Text>
              <Button
                key="start-history"
                label="Turn on history"
                onPress={async () => {
                  await changePrefs($, before => ({
                    ...before,
                    keep_history: true,
                  }))
                  await loadDays($, options)
                }}
              />
            </Box>
          )}
          {set.keep_history && history.length === 0 && (
            <Text dimColor>No finished turns yet.</Text>
          )}
          {set.keep_history && history.length > 0 && (
            <Text size="footnote" dimColor>
              {`Bars show tokens, cached ones included. Last 7 days: ${tokens(thisWeek)}` +
                (change === null
                  ? ''
                  : `, ${change >= 0 ? 'up' : 'down'} ${Math.abs(change)}% on the 7 before`)}
            </Text>
          )}
          {set.keep_history &&
            history.map(one =>
              item(
                `day-${one.date}`,
                one.date,
                one.tokens / topDay,
                `${tokens(one.tokens)} · ${count(one.turns, 'turn')} · ${dollars(one.costUsd)}`,
              ),
            )}

          <Text weight="semibold">Recent turns</Text>
          {recent.length === 0 && <Text dimColor>No finished turns yet.</Text>}
          {recent.map(one => (
            <Text tabular>
              {[
                runTime(one.durationMs),
                ...(one.model === undefined ? [] : [shortModel(one.model)]),
                ...(one.cachePercent === undefined
                  ? []
                  : [`cache ${Math.round(one.cachePercent)}%`]),
                ...(one.costUsd === undefined ? [] : [dollars(one.costUsd)]),
                `${duration(now - one.endedAt)} ago`,
              ].join(' · ')}
            </Text>
          ))}

          <Text weight="semibold">Tools this session</Text>
          {tools.length === 0 && <Text dimColor>No tools used yet.</Text>}
          {tools.slice(0, 15).map(([tool, one]) => (
            <Text tabular>
              {`${toolName(tool)}: ${one.count}` +
                (one.failed === 0 ? '' : `, ${one.failed} failed`)}
            </Text>
          ))}

          <Button
            key="close-details"
            label="Done"
            onPress={async () => {
              await update($, isDetailsOpen, () => false)
              await $.ui.close({ id: DETAILS_PANE })
            }}
          />
        </Box>
      )
    },
  )

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    await read($, tick)
    const set = await currentSettings($, options)
    const [turn, current, repo, isSmall, stopping, named] = await Promise.all([
      read($, lastTurn),
      read($, work),
      read($, git),
      read($, isCompact),
      read($, confirmStop),
      read($, projects),
    ])
    const kept = await read($, savedPrompts)
    const [parts, history, turns, totals, card, pc, log] = await Promise.all([
      read($, breakdown),
      read($, days),
      read($, recentTurns),
      read($, toolTotals),
      read($, gpu),
      read($, system),
      read($, agentLog),
    ])
    const [usage, prompts, cwd, now, agents] = await Promise.all([
      $.session.usage(),
      $.session.turns(),
      $.session.cwd(),
      $.clock.now(),
      $.agent.list(),
    ])
    const { context, cost, rateLimits } = usage
    const { Box, Button, Text } = $.ui.resolve(e)
    const size = set.text_size as 'caption' | 'footnote' | 'body'
    const icon = (symbol: string) => (set.show_icons ? `${symbol} ` : '')
    const rowIcon = (symbol: string) =>
      set.show_row_icons ? icon(symbol) : ''

    // A live reading always wins; a kept one only fills in for a missing one.
    const isLive = (kind: string) => rateLimits.some(one => one.kind === kind)
    const saved = LIMITS.every(one => isLive(one.kind))
      ? null
      : await loadLimits($, now)
    const reading = (kind: string) =>
      rateLimits.find(one => one.kind === kind) ??
      saved?.limits.find(one => one.kind === kind)

    const active = set.show_agents
      ? agents.filter(one => ACTIVE.includes(one.status))
      : []
    const hidden = active.length - set.max_agents
    const finished = set.show_finished
      ? Object.entries(log)
          .filter(
            ([, one]) =>
              one.endedAt !== undefined && now - one.endedAt < FINISHED_MS,
          )
          .slice(-set.max_agents)
      : []

    // Normal, then the warning color, then the high one.
    const fill = (percent: number) =>
      percent >= set.high_percent
        ? set.colors.high
        : percent >= set.warn_percent
          ? set.colors.warn
          : set.colors.normal

    const isTurnOn = e.props.isWorking && current !== null
    const elapsed =
      set.show_activity && isTurnOn ? runTime(now - current.startedAt) : null

    const controls = (
      <Box flexDirection="row" alignItems="center" columnGap={1}>
        <Button
          key="toggle-view"
          label={isSmall ? 'Expand' : 'Compact'}
          plain
          dimColor
          onPress={async () => {
            await setCompact($, !isSmall)
            // The PC is not checked in the small view: read it anew.
            await refreshPc($, options, true)
          }}
        />
        <Button
          key="open-settings"
          label="⚙"
          plain
          dimColor
          onPress={() => openSettings($)}
        />
      </Box>
    )

    if (isSmall) {
      const figure = (label: string, percent: number | undefined) => (
        <Text size={size} tabular>
          {label}{' '}
          {percent === undefined ? (
            '–'
          ) : percent >= set.warn_percent ? (
            <Text color={fill(percent)}>{`${Math.round(percent)}%`}</Text>
          ) : (
            `${Math.round(percent)}%`
          )}
        </Text>
      )
      const note = (words: string) => (
        <Text size={size} dimColor tabular>
          {words}
        </Text>
      )
      return (
        <Box
          flexDirection="row"
          justifyContent="space-between"
          alignItems="center"
          columnGap={2}
          paddingX={1}
        >
          <Box flexDirection="row" flexWrap="wrap" flexShrink={1} columnGap={2}>
            {set.compact_context && figure(set.label_context, context.percent)}
            {LIMITS.filter(one => set[one.compact]).map(({ kind, label }) =>
              figure(
                // `~` marks a kept reading, which may have moved since.
                isLive(kind) || reading(kind) === undefined
                  ? set[label]
                  : `${set[label]} ~`,
                reading(kind)?.percentUsed,
              ),
            )}
            {set.compact_cost && cost !== undefined && note(dollars(cost.usd))}
            {set.compact_git &&
              repo?.branch &&
              note(`${icon(set.icon_branch)}${repo.branch}`)}
            {set.compact_activity &&
              elapsed !== null &&
              note(`${set.label_working} ${elapsed}`)}
            {set.compact_agents &&
              active.length > 0 &&
              note(`${icon(set.icon_agent)}${count(active.length, 'agent')}`)}
          </Box>
          <Box flexShrink={0}>{controls}</Box>
        </Box>
      )
    }

    const bar = (
      percent: number,
      label: string,
      base: number,
      paint: (percent: number) => string = fill,
    ) => {
      const width = Math.round((base * set.bar_length) / 100)
      const height = set.bar_thickness
      const used = clamp(percent) / 100
      if (e.surface === 'terminal') {
        const cells = Math.round(width / 10)
        const filled = Math.round(used * cells)
        return (
          <Text>
            <Text color={paint(percent)}>{'━'.repeat(filled)}</Text>
            <Text dimColor>{'─'.repeat(cells - filled)}</Text>
          </Text>
        )
      }
      const { Svg } = $.ui.resolve(e)
      const source =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
        `<rect width="${width}" height="${height}" rx="${height / 2}" fill="#808080" fill-opacity="0.35"/>` +
        `<rect width="${(used * width).toFixed(1)}" height="${height}" rx="${height / 2}" fill="${paint(percent)}"/></svg>`
      return (
        <Svg
          source={source}
          alt={`${label}: ${Math.round(percent)}% used`}
          width={width}
          height={height}
        />
      )
    }

    const meter = (
      symbol: string,
      label: string,
      percent: number | undefined,
      detail: string,
      width: number,
      note = '',
    ) => (
      <Box flexDirection="row" alignItems="center" columnGap={1}>
        <Text size={size}>{`${rowIcon(symbol)}${label}`}</Text>
        {bar(percent ?? 0, label, width)}
        <Text size={size} tabular>
          {percent === undefined ? '–' : `${Math.round(percent)}%`}
        </Text>
        {detail !== '' && (
          <Text size={size} dimColor tabular>
            {detail}
          </Text>
        )}
        {note !== '' && (
          <Text size={size} color={set.colors.warn} tabular>
            {note}
          </Text>
        )}
      </Box>
    )

    const limit = ({
      kind,
      label,
      icon: symbol,
      windowMs,
    }: (typeof LIMITS)[number]) => {
      const found = reading(kind)
      if (found === undefined) {
        return meter(
          set[symbol],
          set[label],
          undefined,
          'no reading yet',
          100,
        )
      }
      const detail = set.show_resets
        ? [resets(found.resetsAt, now, set.reset_time === 'exact')]
        : []
      if (!isLive(kind) && saved !== null) {
        // No forecast: an old figure over the time since would read too low.
        detail.push(`${duration(now - saved.savedAt)} ago`)
        return meter(
          set[symbol],
          set[label],
          found.percentUsed,
          detail.join(' · '),
          100,
        )
      }
      return meter(
        set[symbol],
        set[label],
        found.percentUsed,
        detail.join(' · '),
        100,
        set.show_forecast ? forecast(found, windowMs, now) : '',
      )
    }

    const quiet = (symbol: string, words: string[]) =>
      words.length === 0 ? null : (
        <Text size={size} dimColor tabular wrap="truncate-end">
          {`${rowIcon(symbol)}${words.join(' · ')}`}
        </Text>
      )

    // The PC's own levels and colors, apart from Claude usage's.
    const pcFill = (percent: number) =>
      PC_PALETTE[
        percent >= set.pc_high
          ? set.pc_color_high
          : percent >= set.pc_warn
            ? set.pc_color_warn
            : set.pc_color_normal
      ] ?? set.colors.normal

    const pcItems = (): PcItem[] => [
      ...(set.show_cpu && pc?.cpu !== undefined
        ? [
            {
              key: 'cpu',
              icon: set.icon_cpu,
              label: 'CPU',
              percent: pc.cpu,
              detail: '',
            },
          ]
        : []),
      ...(set.show_gpu && card !== null
        ? [
            {
              key: 'gpu',
              icon: set.icon_gpu,
              label: 'GPU',
              percent: card.use,
              detail: '',
            },
          ]
        : []),
      ...(set.show_gpu_memory && card !== null && card.memoryTotal > 0
        ? [
            {
              key: 'gpu-memory',
              icon: set.icon_gpu_memory,
              label: 'GPU memory',
              percent: (card.memoryUsed / card.memoryTotal) * 100,
              detail: `${(card.memoryUsed / 1024).toFixed(1)} / ${(card.memoryTotal / 1024).toFixed(1)} GB`,
            },
          ]
        : []),
      // Degrees, with the levels read as degrees too.
      ...(set.show_gpu_temp && card !== null
        ? [
            {
              key: 'gpu-temp',
              icon: set.icon_gpu_temp,
              label: 'GPU temp',
              percent: card.temperature,
              value: `${Math.round(card.temperature)}°C`,
              detail: '',
            },
          ]
        : []),
      ...(set.show_ram && pc !== null && pc.ramTotal > 0
        ? [
            {
              key: 'ram',
              icon: set.icon_ram,
              label: 'RAM',
              percent: (pc.ramUsed / pc.ramTotal) * 100,
              detail: `${gigabytes(pc.ramUsed)} / ${gigabytes(pc.ramTotal)} GB`,
            },
          ]
        : []),
      ...(set.show_disk && pc !== null
        ? shownDisks(set, pc, cwd).map(one => ({
            key: `disk-${one.drive}`,
            icon: set.icon_disk,
            label: `Disk ${one.drive}:`,
            percent: (1 - one.free / one.total) * 100,
            detail: `${gigabytes(one.free)} GB free`,
          }))
        : []),
    ]

    const rows: Record<RowId, () => JSX.Element | null> = {
      prompts: () =>
        !set.button_prompts || kept.length === 0 ? null : (
          <Box flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={1}>
            {set.show_row_icons && set.show_icons && (
              <Text size={size}>{set.icon_prompts}</Text>
            )}
            {kept.map(one => (
              <Button
                key={`use-${one.id}`}
                label={one.name}
                onPress={press =>
                  choosePrompt($, options, one.text, press.surface)
                }
              />
            ))}
          </Box>
        ),

      header: () => {
        const project = set.show_project
          ? named[repo?.root ?? cwd]
          : undefined
        const folder =
          project?.name ??
          (set.folder_path === 'short' ? shortPath(cwd) : cwd)
        const changes = [
          ...(set.show_files && repo?.files ? [count(repo.files, 'file')] : []),
          ...(set.show_lines && repo?.added !== undefined
            ? [`+${repo.added} −${repo.removed ?? 0}`]
            : []),
        ].join(' ')
        const place = set.show_git
          ? [
              ...(set.show_branch && repo?.branch
                ? [`${icon(set.icon_branch)}${repo.branch}`]
                : []),
              ...(changes === '' ? [] : [changes]),
              ...(set.show_unpublished && repo?.unpublished
                ? [`↑${repo.unpublished} unpublished`]
                : []),
            ].join(' · ')
          : ''
        const facts = [
          ...(set.show_session_time
            ? [`session ${duration(now - usage.startedAt)}`]
            : []),
          ...(set.show_prompts ? [count(prompts, 'prompt')] : []),
          // A local list-price estimate, not a charge on a subscription.
          ...(set.show_cost && cost !== undefined ? [dollars(cost.usd)] : []),
        ].join(' · ')

        return (
          <Box
            flexDirection="row"
            flexWrap="wrap"
            justifyContent="space-between"
            alignItems="center"
            columnGap={2}
          >
            <Box
              key="place"
              flexDirection="row"
              flexGrow={1}
              flexShrink={1}
              width={!set.show_folder && place === '' ? 0 : place === '' ? 24 : 40}
              minWidth={0}
              columnGap={2}
            >
              {set.show_folder && (
                <Box flexShrink={1} minWidth={0}>
                  <Text
                    size={size}
                    wrap="truncate-end"
                    {...(project?.color === undefined
                      ? {}
                      : { color: project.color })}
                  >
                    {`${icon(project?.icon ?? set.icon_folder)}${folder}`}
                  </Text>
                </Box>
              )}
              {place !== '' && (
                <Box flexShrink={1} minWidth={0}>
                  <Text size={size} wrap="truncate-end">
                    {place}
                  </Text>
                </Box>
              )}
            </Box>
            <Box
              key="facts"
              flexDirection="row"
              flexWrap="wrap"
              alignItems="center"
              flexShrink={1}
              columnGap={1}
            >
              {facts !== '' && (
                <Text size={size} dimColor tabular>
                  {`${rowIcon(set.icon_session)}${facts}`}
                </Text>
              )}
              {set.button_copy && (
                <Button
                  key="copy-path"
                  label="Copy path"
                  plain
                  dimColor
                  onPress={async press => {
                    const target = { text: cwd, surface: press.surface }
                    const copied = await $.ui.copy(target).catch(() => ({
                      isCopied: false,
                    }))
                    $.ui.toast(
                      copied.isCopied
                        ? 'Folder path copied'
                        : 'The folder path could not be copied',
                    )
                  }}
                />
              )}
              {set.button_details && (
                <Button
                  key="open-details"
                  label="Details"
                  plain
                  dimColor
                  onPress={() => openDetails($, options)}
                />
              )}
              {controls}
            </Box>
          </Box>
        )
      },

      context: () => {
        const tokensUsed =
          context.tokens === undefined
            ? `${tokens(context.window)} window`
            : `${tokens(context.tokens)} / ${tokens(context.window)}`
        const isFull =
          set.show_context_warning &&
          context.percent !== undefined &&
          context.percent >= set.context_warn_percent
        if (!set.show_context && !isFull) return null
        return (
          <Box flexDirection="column">
            {set.show_context &&
              meter(
                set.icon_context,
                set.label_context,
                context.percent,
                set.show_context_tokens ? tokensUsed : '',
                200,
              )}
            {isFull && (
              <Text size={size} color={set.colors.warn}>
                {`⚠ Context is ${context.percent}% full. Use /compact or start a new session.`}
              </Text>
            )}
          </Box>
        )
      },

      limits: () => {
        const shown = LIMITS.filter(one => set[one.show])
        return shown.length === 0 ? null : (
          <Box flexDirection="row" flexWrap="wrap" columnGap={3}>
            {shown.map(limit)}
          </Box>
        )
      },

      activity: () => {
        // The button stays with the turn, whatever else of it is shown.
        const canStop = set.button_stop && isTurnOn
        if (!isTurnOn || (elapsed === null && !canStop)) return null
        const { running, tools, turnId } = current
        const first = running[0]
        const words =
          elapsed === null
            ? []
            : [
                set.show_timer
                  ? `${set.label_working} ${elapsed}`
                  : set.label_working,
                ...(set.show_current_tool && first !== undefined
                  ? [
                      `Running: ${toolName(first.tool)}` +
                        (running.length > 1 ? ` +${running.length - 1}` : ''),
                    ]
                  : []),
                ...(set.show_tool_count ? [`${count(tools, 'tool')} used`] : []),
              ]
        return (
          <Box flexDirection="row" alignItems="center" columnGap={2}>
            {words.length > 0 && (
              <Box flexShrink={1} minWidth={0}>
                <Text size={size} tabular wrap="truncate-end">
                  {`${rowIcon(set.icon_working)}${words.join(' · ')}`}
                </Text>
              </Box>
            )}
            {canStop && stopping !== turnId && (
              <Button
                key="stop-turn"
                label="Stop"
                plain
                dimColor
                onPress={() => update($, confirmStop, () => turnId)}
              />
            )}
            {canStop && stopping === turnId && (
              <Text size={size}>Stop this turn?</Text>
            )}
            {canStop && stopping === turnId && (
              <Button
                key="confirm-stop"
                label="Yes, stop"
                plain
                onPress={async () => {
                  await update($, confirmStop, () => null)
                  // Refused by the engine if that turn is no longer the one on.
                  await $.turn.abort({ turnId }).catch(() => {
                    $.ui.toast('That turn could not be stopped')
                  })
                }}
              />
            )}
            {canStop && stopping === turnId && (
              <Button
                key="cancel-stop"
                label="Cancel"
                plain
                dimColor
                onPress={() => update($, confirmStop, () => null)}
              />
            )}
          </Box>
        )
      },

      lastTurn: () => {
        // `/clear` starts the session over: a turn from before it is not shown.
        if (!set.show_last_turn || turn === null) return null
        if (turn.endedAt < usage.startedAt) return null
        const model =
          turn.model !== undefined && set.model_names === 'short'
            ? shortModel(turn.model)
            : turn.model
        const head =
          (set.show_turn_length ? ` ${runTime(turn.durationMs)}` : '') +
          (set.show_turn_model && model !== undefined ? ` on ${model}` : '')
        const words = [
          ...(head === '' ? [] : [`${set.label_last_turn}${head}`]),
          ...(set.show_turn_cost && turn.costUsd !== undefined
            ? [dollars(turn.costUsd)]
            : []),
          ...(set.show_cache && turn.cachePercent !== undefined
            ? [`cache ${Math.round(turn.cachePercent)}%`]
            : []),
          ...(set.show_idle && !e.props.isWorking
            ? [`idle ${duration(now - turn.endedAt)}`]
            : []),
        ]
        // Without its length and model, the label still says what it is of.
        return quiet(
          set.icon_last_turn,
          head === '' && words.length > 0
            ? [`${set.label_last_turn}: ${words[0] ?? ''}`, ...words.slice(1)]
            : words,
        )
      },

      breakdown: () =>
        set.show_breakdown && parts.length > 0
          ? quiet(set.icon_breakdown, [
              'Context est.',
              ...parts
                .slice(0, 5)
                .map(one => `${one.name} ${tokens(one.tokens)}`),
            ])
          : null,

      recent: () => {
        const recent = turns.filter(one => one.endedAt >= usage.startedAt)
        return set.show_recent_turns && recent.length > 0
          ? quiet(set.icon_recent, [
              `Recent: ${recent
                .slice(0, 3)
                .map(one =>
                  [
                    runTime(one.durationMs),
                    ...(one.model === undefined ? [] : [shortModel(one.model)]),
                    ...(one.cachePercent === undefined
                      ? []
                      : [`${Math.round(one.cachePercent)}%`]),
                  ].join(' '),
                )
                .join(' | ')}`,
            ])
          : null
      },

      tools: () => {
        const used = Object.entries(
          totals !== null && totals.since === usage.startedAt
            ? totals.tools
            : {},
        )
        const failed = used.reduce((sum, [, one]) => sum + one.failed, 0)
        const top = used
          .sort(([, a], [, b]) => b.count - a.count)
          .slice(0, 3)
          .map(([tool, one]) => `${toolName(tool)} ${one.count}`)
        return quiet(set.icon_tools, [
          ...(set.show_top_tools && top.length > 0
            ? [`Most used: ${top.join(', ')}`]
            : []),
          ...(set.show_failed ? [`${count(failed, 'failed tool')}`] : []),
        ])
      },

      today: () => {
        if (!set.keep_history || !set.show_today) return null
        const today = history.find(one => one.date === dayKey(now))
        return quiet(
          set.icon_today,
          today === undefined
            ? ['Today: no finished turns yet']
            : [
                `Today: ${count(today.turns, 'turn')}`,
                `${tokens(today.tokens)} tokens`,
                dollars(today.costUsd),
              ],
        )
      },

      pc: () => {
        if (set.pc_bars) {
          const items = pcItems()
          return items.length === 0 ? null : (
            <Box flexDirection="row" flexWrap="wrap" columnGap={3}>
              {items.map(one => (
                <Box
                  key={`pc-${one.key}`}
                  flexDirection="row"
                  alignItems="center"
                  columnGap={1}
                >
                  <Text size={size}>
                    {`${rowIcon(one.icon)}${one.label}`}
                  </Text>
                  {bar(one.percent, one.label, 60, pcFill)}
                  <Text size={size} tabular>
                    {one.value ?? `${Math.round(one.percent)}%`}
                  </Text>
                  {one.detail !== '' && (
                    <Text size={size} dimColor tabular>
                      {one.detail}
                    </Text>
                  )}
                </Box>
              ))}
            </Box>
          )
        }
        return quiet(set.icon_pc, [
          ...(set.show_cpu && pc?.cpu !== undefined
            ? [`CPU ${Math.round(pc.cpu)}%`]
            : []),
          ...(set.show_gpu && card !== null ? [`GPU ${card.use}%`] : []),
          ...(set.show_gpu_memory && card !== null
            ? [
                `GPU memory ${(card.memoryUsed / 1024).toFixed(1)} / ${(card.memoryTotal / 1024).toFixed(1)} GB`,
              ]
            : []),
          ...(set.show_gpu_temp && card !== null
            ? [`GPU ${Math.round(card.temperature)}°C`]
            : []),
          ...(set.show_ram && pc !== null
            ? [`RAM ${gigabytes(pc.ramUsed)} / ${gigabytes(pc.ramTotal)} GB`]
            : []),
          ...(set.show_disk && pc !== null
            ? shownDisks(set, pc, cwd).map(
                one =>
                  `${one.drive}: ${gigabytes(one.free)} of ${gigabytes(one.total)} GB free`,
              )
            : []),
        ])
      },

      agents: () => {
        if (active.length === 0 && finished.length === 0) return null
        return (
          <Box flexDirection="column">
            {active.slice(0, set.max_agents).map(one => {
              const parent =
                one.parentId === undefined
                  ? undefined
                  : agents.find(each => each.id === one.parentId)
              const progress = one.label.split('\n')[0]?.trim() ?? ''
              const graph = set.show_agent_graph ? spark(one.tokenSamples) : ''
              const details = [
                ...(set.show_agent_type ? [one.type] : []),
                ...(set.show_agent_time ? [runTime(now - one.startTime)] : []),
                ...(set.show_agent_tokens && one.tokenCount > 0
                  ? [`${tokens(one.tokenCount)} tokens`]
                  : []),
                ...(graph === '' ? [] : [graph]),
                ...(set.show_agent_model && one.model !== undefined
                  ? [
                      set.model_names === 'full'
                        ? one.model
                        : shortModel(one.model),
                    ]
                  : []),
                ...(set.show_agent_cost && one.cost !== undefined
                  ? [dollars(one.cost.usd)]
                  : []),
                ...(set.show_agent_parent
                  ? [
                      `started by ${
                        one.spawnedBy ??
                        (one.parentId === undefined
                          ? 'main session'
                          : (parent?.description ?? 'another agent'))
                      }`,
                    ]
                  : []),
              ].join(' · ')
              return (
                <Box key={`agent-${one.id}`} flexDirection="column">
                  {/* Where there is too little room, the details go below. */}
                  <Box
                    key={`row-${one.id}`}
                    flexDirection="row"
                    flexWrap="wrap"
                    justifyContent="space-between"
                    columnGap={2}
                  >
                    <Box
                      key={`task-${one.id}`}
                      flexGrow={1}
                      flexShrink={1}
                      width={24}
                      minWidth={0}
                    >
                      <Text size={size} wrap="truncate-end">
                        {`${icon(set.icon_agent)}${one.description}`}
                      </Text>
                    </Box>
                    {details !== '' && (
                      <Box flexShrink={1} minWidth={0}>
                        <Text size={size} dimColor tabular>
                          {details}
                        </Text>
                      </Box>
                    )}
                  </Box>
                  {set.show_agent_progress &&
                    progress !== '' &&
                    progress !== one.description && (
                      <Text size={size} dimColor wrap="truncate-end">
                        {`↳ ${progress}`}
                      </Text>
                    )}
                </Box>
              )
            })}
            {hidden > 0 && (
              <Text size={size} dimColor>
                +{hidden} more
              </Text>
            )}
            {finished.map(([id, one]) => (
              <Box
                key={`finished-${id}`}
                flexDirection="row"
                justifyContent="space-between"
                columnGap={2}
              >
                <Box flexShrink={1} minWidth={0}>
                  <Text size={size} dimColor wrap="truncate-end">
                    {`${one.hasFailed === true ? '❌' : '✅'} ${one.description}`}
                  </Text>
                </Box>
                {set.show_agent_type && (
                  <Text size={size} dimColor>
                    {one.type}
                  </Text>
                )}
              </Box>
            ))}
          </Box>
        )
      },
    }

    return (
      <Box flexDirection="column" paddingX={1}>
        {set.rows.map(id => rows[id]())}
      </Box>
    )
  })
}
