import type { PluginOptions } from 'claude-code'

import type { Prefs, Prompt } from '../types'

export const SECTIONS = [
  'Look',
  'Icons',
  'Rows',
  'Usage',
  'Work',
  'Agents',
  'Git',
  'PC',
  'Alerts',
  'Notify',
  'Sounds',
  'Prompts',
  'Buttons',
  'Compact',
] as const
export type Section = (typeof SECTIONS)[number]

// [key, section, label, default, in the Minimal preset]. `Balanced` is the
// defaults, and `Everything` is all of them on. None makes a Claude request.
const toggle = <K extends string>(
  key: K,
  section: Section,
  label: string,
  isOn: boolean,
  isMinimal = false,
) => ({ key, section, label, isOn, isMinimal })

export const TOGGLES = [
  toggle('show_icons', 'Icons', 'Icons', true, true),
  toggle('show_row_icons', 'Icons', 'Icons on every row', false),

  toggle('show_folder', 'Rows', 'Folder', true),
  toggle('show_session_time', 'Rows', 'Session time', true),
  toggle('show_prompts', 'Rows', 'Prompts', true),
  toggle('show_cost', 'Rows', 'Session cost (est.)', true),
  toggle('show_context', 'Rows', 'Context', true, true),
  toggle('show_context_tokens', 'Rows', 'Context tokens', true),
  toggle('show_five_hour', 'Rows', '5-hour limit', true, true),
  toggle('show_weekly', 'Rows', 'Weekly limit', true, true),
  toggle('show_resets', 'Rows', 'Reset times', true, true),
  toggle('show_last_turn', 'Rows', 'Last turn', true),
  toggle('show_turn_length', 'Rows', 'Last turn: length', true),
  toggle('show_turn_model', 'Rows', 'Last turn: model', true),
  toggle('show_cache', 'Rows', 'Last turn: cache', true),
  toggle('show_idle', 'Rows', 'Last turn: idle time', true),

  toggle('show_forecast', 'Usage', 'Limit forecast', true),
  toggle('show_breakdown', 'Usage', 'Context breakdown (est.)', false),
  toggle('show_turn_cost', 'Usage', 'Cost per turn (est.)', false),
  toggle('keep_history', 'Usage', 'Save daily history', false),
  toggle('show_today', 'Usage', "Today's totals (needs history)", false),

  toggle('show_activity', 'Work', 'Current work', true),
  toggle('show_timer', 'Work', 'Live timer', true),
  toggle('show_current_tool', 'Work', 'Current tool', true),
  toggle('show_tool_count', 'Work', 'Tool count', true),
  toggle('show_failed', 'Work', 'Failed tools', false),
  toggle('show_top_tools', 'Work', 'Most-used tools', false),
  toggle('show_recent_turns', 'Work', 'Recent turns', false),

  toggle('show_agents', 'Agents', 'Agents', true),
  toggle('show_agent_type', 'Agents', 'Type', true),
  toggle('show_agent_time', 'Agents', 'Running time', true),
  toggle('show_agent_tokens', 'Agents', 'Tokens', true),
  toggle('show_agent_model', 'Agents', 'Model', true),
  toggle('show_agent_cost', 'Agents', 'Cost (est.)', false),
  toggle('show_agent_progress', 'Agents', 'Latest progress', false),
  toggle('show_agent_graph', 'Agents', 'Token graph', false),
  toggle('show_agent_parent', 'Agents', 'Started by', false),
  toggle('show_finished', 'Agents', 'Finished agents, for 30s', false),

  toggle('show_git', 'Git', 'Git', true),
  toggle('show_branch', 'Git', 'Branch', true),
  toggle('show_files', 'Git', 'Changed files', true),
  toggle('show_lines', 'Git', 'Changed lines', true),
  toggle('show_unpublished', 'Git', 'Unpublished commits', false),
  toggle('show_project', 'Git', 'Project name, icon and color', true),

  toggle('pc_bars', 'PC', 'Show as bars', true, true),
  toggle('show_cpu', 'PC', 'CPU use', false),
  toggle('show_gpu', 'PC', 'GPU use', false),
  toggle('show_gpu_memory', 'PC', 'GPU memory', false),
  toggle('show_gpu_temp', 'PC', 'GPU temperature', false),
  toggle('show_ram', 'PC', 'RAM', false),
  toggle('show_disk', 'PC', 'Disk space', false),

  toggle('limit_alerts', 'Alerts', 'Limit alerts', true),
  toggle('alert_five_hour', 'Alerts', 'Alert: 5-hour limit', true),
  toggle('alert_weekly', 'Alerts', 'Alert: weekly limit', true),
  toggle('show_context_warning', 'Alerts', 'Context warning', true, true),
  toggle('alert_agent', 'Alerts', 'Alert: agent finished', false),
  toggle('alert_cache', 'Alerts', 'Alert: cache drops', false),
  toggle('alert_budget', 'Alerts', 'Alert: session budget (est.)', false),

  toggle('notify_turn', 'Notify', 'Claude finishes', false),
  toggle('notify_agent', 'Notify', 'An agent finishes', false),
  toggle('notify_limit', 'Notify', 'Near a limit', false),

  toggle('sound_turn', 'Sounds', 'Sound: Claude finishes', false),
  toggle('sound_agent', 'Sounds', 'Sound: an agent finishes', false),
  toggle('sound_limit', 'Sounds', 'Sound: near a limit', false),
  toggle('speak_turn', 'Sounds', 'Speech: Claude finishes', false),
  toggle('speak_agent', 'Sounds', 'Speech: an agent finishes', false),
  toggle('speak_limit', 'Sounds', 'Speech: near a limit', false),
  toggle('beep_cpu', 'Sounds', 'Beep: CPU use', false),
  toggle('beep_gpu', 'Sounds', 'Beep: GPU use', false),
  toggle('beep_gpu_memory', 'Sounds', 'Beep: GPU memory', false),
  toggle('beep_ram', 'Sounds', 'Beep: RAM', false),

  toggle('button_prompts', 'Prompts', 'Saved prompt buttons', false),

  toggle('button_copy', 'Buttons', 'Copy folder path', false),
  toggle('button_stop', 'Buttons', 'Stop the current turn', false),
  toggle('button_details', 'Buttons', 'Details panel', false),

  toggle('compact_context', 'Compact', 'Context', true, true),
  toggle('compact_five_hour', 'Compact', '5-hour limit', true, true),
  toggle('compact_weekly', 'Compact', 'Weekly limit', true, true),
  toggle('compact_activity', 'Compact', 'Current work', true),
  toggle('compact_agents', 'Compact', 'Agents', true),
  toggle('compact_cost', 'Compact', 'Session cost (est.)', false),
  toggle('compact_git', 'Compact', 'Git branch', false),
] as const

const number = <K extends string>(
  key: K,
  section: Section,
  label: string,
  value: number,
  step: number,
  min: number,
  max: number,
  before = '',
  after = '',
) => ({ key, section, label, value, step, min, max, before, after })

export const NUMBERS = [
  number('bar_length', 'Look', 'Bar length', 100, 25, 50, 200, '', '%'),
  number('bar_thickness', 'Look', 'Bar thickness', 6, 2, 2, 14, '', 'px'),
  number('max_agents', 'Agents', 'Most agent rows', 5, 1, 1, 10),
  number('warn_percent', 'Alerts', 'Warning level', 75, 5, 1, 100, '', '%'),
  number('high_percent', 'Alerts', 'High level', 90, 5, 1, 100, '', '%'),
  number('context_warn_percent', 'Alerts', 'Context warning level', 75, 5, 1, 100, '', '%'),
  number('cache_drop', 'Alerts', 'Cache drop, in points', 30, 10, 10, 90),
  number('speech_volume', 'Sounds', 'Speech volume', 80, 10, 10, 100, '', '%'),
  number('budget_usd', 'Alerts', 'Session budget', 10, 5, 1, 500, '$'),
  number('pc_warn', 'PC', 'Yellow from', 50, 5, 1, 100, '', '%'),
  number('pc_high', 'PC', 'Red from', 70, 5, 1, 100, '', '%'),
  number('pc_check_seconds', 'PC', 'Check every', 15, 5, 5, 120, '', 's'),
  number('beep_once', 'Sounds', 'One beep from', 50, 5, 1, 100, '', '%'),
  number('beep_twice', 'Sounds', 'Two beeps from', 60, 5, 1, 100, '', '%'),
] as const

const choice = <K extends string>(
  key: K,
  section: Section,
  label: string,
  value: string,
  options: readonly { value: string; label: string }[],
) => ({ key, section, label, value, options })

// The PC bars' own colors, apart from the Claude usage bars' theme.
export const PC_PALETTE: Record<string, string> = {
  green: '#3b9150',
  blue: '#2f7de1',
  teal: '#0d9488',
  violet: '#8b5cf6',
  gray: '#808080',
  yellow: '#e0a800',
  orange: '#ea7317',
  red: '#e5484d',
  pink: '#d9578c',
}
const PC_COLORS = Object.keys(PC_PALETTE).map(value => ({
  value,
  label: value[0]?.toUpperCase() + value.slice(1),
}))

export const CHOICES = [
  choice('theme', 'Look', 'Color theme', 'default', [
    { value: 'default', label: 'Blue' },
    { value: 'ocean', label: 'Ocean' },
    { value: 'forest', label: 'Forest' },
    { value: 'sunset', label: 'Sunset' },
    { value: 'violet', label: 'Violet' },
    { value: 'mono', label: 'Gray' },
    { value: 'custom', label: 'Custom' },
  ]),
  choice('text_size', 'Look', 'Text size', 'footnote', [
    { value: 'caption', label: 'Small' },
    { value: 'footnote', label: 'Normal' },
    { value: 'body', label: 'Large' },
  ]),
  choice('reset_time', 'Look', 'Reset times', 'countdown', [
    { value: 'countdown', label: 'Countdown' },
    { value: 'exact', label: 'Exact time' },
  ]),
  choice('folder_path', 'Look', 'Folder path', 'full', [
    { value: 'full', label: 'Full' },
    { value: 'short', label: 'Short' },
  ]),
  choice('disk_mode', 'PC', 'Disks', 'current', [
    { value: 'current', label: "This project's drive" },
    { value: 'all', label: 'All drives' },
    { value: 'chosen', label: 'Choose drives' },
  ]),
  choice('pc_color_normal', 'PC', 'Color below yellow', 'green', PC_COLORS),
  choice('pc_color_warn', 'PC', 'Yellow color', 'yellow', PC_COLORS),
  choice('pc_color_high', 'PC', 'Red color', 'red', PC_COLORS),
  choice('voice', 'Sounds', 'Voice', 'default', [
    { value: 'default', label: 'Windows default' },
    { value: 'Microsoft David Desktop', label: 'David' },
    { value: 'Microsoft Zira Desktop', label: 'Zira' },
  ]),
  choice('prompt_action', 'Prompts', 'When clicked', 'fill', [
    { value: 'fill', label: 'Put in message box' },
    { value: 'copy', label: 'Copy' },
  ]),
  choice('model_names', 'Look', 'Model names', 'auto', [
    { value: 'auto', label: 'Short for agents' },
    { value: 'short', label: 'Short' },
    { value: 'full', label: 'Full' },
  ]),
] as const

const text = <K extends string>(
  key: K,
  label: string,
  value: string,
  kind: 'color' | 'icon' | 'label',
) => ({
  key,
  section: kind === 'icon' ? ('Icons' as const) : ('Look' as const),
  label,
  value,
  kind,
})

export const TEXTS = [
  text('color_normal', 'Custom color: normal', '#2f7de1', 'color'),
  text('color_warn', 'Custom color: warning', '#f5a524', 'color'),
  text('color_high', 'Custom color: high', '#e5484d', 'color'),
  text('icon_folder', 'Folder icon', '📁', 'icon'),
  text('icon_branch', 'Branch icon', '🌿', 'icon'),
  text('icon_agent', 'Agent icon', '⏳', 'icon'),
  text('icon_session', 'Session icon', '💬', 'icon'),
  text('icon_context', 'Context icon', '🧠', 'icon'),
  text('icon_five_hour', '5-hour icon', '🕔', 'icon'),
  text('icon_weekly', 'Weekly icon', '📅', 'icon'),
  text('icon_working', 'Current work icon', '⚡', 'icon'),
  text('icon_last_turn', 'Last turn icon', '🏁', 'icon'),
  text('icon_breakdown', 'Context breakdown icon', '🧩', 'icon'),
  text('icon_recent', 'Recent turns icon', '📜', 'icon'),
  text('icon_tools', 'Tool totals icon', '🔧', 'icon'),
  text('icon_today', "Today's totals icon", '📊', 'icon'),
  text('icon_pc', 'PC icon, in words', '💻', 'icon'),
  text('icon_cpu', 'CPU icon', '💻', 'icon'),
  text('icon_gpu', 'GPU icon', '🎮', 'icon'),
  text('icon_gpu_memory', 'GPU memory icon', '💾', 'icon'),
  text('icon_gpu_temp', 'GPU temp icon', '🌡️', 'icon'),
  text('icon_ram', 'RAM icon', '🧮', 'icon'),
  text('icon_disk', 'Disk icon', '💽', 'icon'),
  text('icon_prompts', 'Saved prompts icon', '📝', 'icon'),
  text('label_context', 'Context label', 'Context', 'label'),
  text('label_five_hour', '5-hour label', '5-hour', 'label'),
  text('label_weekly', 'Weekly label', 'Weekly', 'label'),
  text('label_last_turn', 'Last turn label', 'Last turn', 'label'),
  text('label_working', 'Working label', 'Working', 'label'),
] as const

export const ROWS = [
  { id: 'header', label: 'Folder and session' },
  { id: 'context', label: 'Context' },
  { id: 'limits', label: 'Limits' },
  { id: 'activity', label: 'Current work' },
  { id: 'lastTurn', label: 'Last turn' },
  { id: 'breakdown', label: 'Context breakdown' },
  { id: 'recent', label: 'Recent turns' },
  { id: 'tools', label: 'Tool totals' },
  { id: 'today', label: "Today's totals" },
  { id: 'pc', label: 'PC' },
  { id: 'agents', label: 'Agents' },
  { id: 'prompts', label: 'Saved prompts' },
] as const
export type RowId = (typeof ROWS)[number]['id']

export type ToggleKey = (typeof TOGGLES)[number]['key']
export type NumberKey = (typeof NUMBERS)[number]['key']
export type ChoiceKey = (typeof CHOICES)[number]['key']
export type TextKey = (typeof TEXTS)[number]['key']
export type Settings = Record<ToggleKey, boolean> &
  Record<NumberKey, number> &
  Record<ChoiceKey | TextKey, string> & {
    rows: RowId[]
    /** The drives chosen to show, as letters; empty until one is chosen. */
    disks: string[]
    colors: { normal: string; warn: string; high: string }
  }

export const THEMES: Record<string, Settings['colors']> = {
  default: { normal: '#2f7de1', warn: '#f5a524', high: '#e5484d' },
  ocean: { normal: '#0d9488', warn: '#b5851f', high: '#e5484d' },
  forest: { normal: '#3b9150', warn: '#b5851f', high: '#dc4a3d' },
  sunset: { normal: '#d9578c', warn: '#b5851f', high: '#dc2f2f' },
  violet: { normal: '#8b5cf6', warn: '#b5851f', high: '#e5484d' },
  mono: { normal: '#808080', warn: '#b5851f', high: '#e5484d' },
}

const COLOR = /^#[0-9a-f]{6}$/i
const MAX_TEXT = { icon: 8, label: 24 } as const

export const isColor = (value: string) => COLOR.test(value)

// One line, trimmed and cut between characters; undefined when it is no value.
export const cleanText = (
  value: unknown,
  kind: 'color' | 'icon' | 'label',
): string | undefined => {
  if (typeof value !== 'string') return undefined
  const line = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  if (kind === 'color') return isColor(line) ? line.toLowerCase() : undefined
  const cut = [...line].slice(0, MAX_TEXT[kind]).join('')
  return cut === '' ? undefined : cut
}

// Every row once: the known ones in the order given, then any left out.
export const cleanRows = (value: unknown): RowId[] => {
  const given = typeof value === 'string' ? value.split(',') : []
  const known = given.flatMap(id => {
    const row = ROWS.find(one => one.id === id)
    return row === undefined ? [] : [row.id]
  })
  return [...new Set<RowId>([...known, ...ROWS.map(one => one.id)])]
}

// Drive letters, each once, in the order given.
export const cleanDrives = (value: unknown): string[] =>
  typeof value === 'string'
    ? [
        ...new Set(
          value
            .toUpperCase()
            .split(',')
            .filter(one => /^[A-Z]$/.test(one)),
        ),
      ]
    : []

// Keeps the settings with a usable value, and drops anything else.
export const cleanPrefs = (value: unknown): Prefs => {
  const clean: Prefs = {}
  if (typeof value !== 'object' || value === null) return clean
  const given = value as Record<string, unknown>
  for (const { key } of TOGGLES) {
    const one = given[key]
    if (typeof one === 'boolean') clean[key] = one
  }
  for (const { key, min, max } of NUMBERS) {
    const one = given[key]
    if (typeof one === 'number' && one >= min && one <= max) clean[key] = one
  }
  for (const { key, options } of CHOICES) {
    const one = given[key]
    if (typeof one === 'string' && options.some(each => each.value === one)) {
      clean[key] = one
    }
  }
  for (const { key, kind } of TEXTS) {
    const one = cleanText(given[key], kind)
    if (one !== undefined) clean[key] = one
  }
  if (typeof given.row_order === 'string') {
    clean.row_order = cleanRows(given.row_order).join(',')
  }
  if (typeof given.disk_list === 'string') {
    clean.disk_list = cleanDrives(given.disk_list).join(',')
  }
  return clean
}

const DEFAULTS: Prefs = Object.fromEntries([
  ...TOGGLES.map(one => [one.key, one.isOn] as const),
  ...NUMBERS.map(one => [one.key, one.value] as const),
  ...CHOICES.map(one => [one.key, one.value] as const),
  ...TEXTS.map(one => [one.key, one.value] as const),
])

// The panel's choices, over settings.json's, over the defaults.
export const settle = (options: PluginOptions, prefs: Prefs): Settings => {
  const all = {
    ...DEFAULTS,
    ...cleanPrefs(options),
    ...cleanPrefs(prefs),
  } as Record<string, unknown> as Omit<Settings, 'rows' | 'colors' | 'disks'> & {
    row_order?: string
    disk_list?: string
  }
  const custom = {
    normal: all.color_normal,
    warn: all.color_warn,
    high: all.color_high,
  }
  return {
    ...all,
    max_agents: Math.round(all.max_agents),
    high_percent: Math.max(all.warn_percent, all.high_percent),
    pc_high: Math.max(all.pc_warn, all.pc_high),
    beep_twice: Math.max(all.beep_once, all.beep_twice),
    rows: cleanRows(all.row_order),
    disks: cleanDrives(all.disk_list),
    colors: all.theme === 'custom' ? custom : (THEMES[all.theme] ?? custom),
  }
}

// Each first level of a pair never goes above the second.
const PAIRS: readonly [NumberKey, NumberKey][] = [
  ['warn_percent', 'high_percent'],
  ['pc_warn', 'pc_high'],
  ['beep_once', 'beep_twice'],
]

// The next multiple of the step, in range, with warning never above high.
export const stepped = (
  set: Settings,
  key: NumberKey,
  direction: 1 | -1,
): number => {
  const row = NUMBERS.find(one => one.key === key)
  if (row === undefined) return set[key]
  const { step } = row
  const next =
    direction > 0
      ? Math.floor(set[key] / step) * step + step
      : Math.ceil(set[key] / step) * step - step
  const below = PAIRS.find(([, upper]) => upper === key)?.[0]
  const above = PAIRS.find(([lower]) => lower === key)?.[1]
  const low = below === undefined ? row.min : set[below]
  const top = above === undefined ? row.max : set[above]
  return Math.max(low, Math.min(top, next))
}

export const moved = (rows: RowId[], id: RowId, by: 1 | -1): RowId[] => {
  const from = rows.indexOf(id)
  const to = from + by
  if (from < 0 || to < 0 || to >= rows.length) return rows
  const next = rows.filter(one => one !== id)
  next.splice(to, 0, id)
  return next
}

export const MAX_PROMPTS = 8
const MAX_PROMPT = 4_000

// Lines and tabs stay; undefined when there is nothing to it.
export const cleanPromptText = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  const kept = value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .trim()
  const cut = [...kept].slice(0, MAX_PROMPT).join('')
  return cut === '' ? undefined : cut
}

export const cleanPrompts = (value: unknown): Prompt[] => {
  if (!Array.isArray(value)) return []
  const found: Prompt[] = []
  for (const one of value as unknown[]) {
    if (typeof one !== 'object' || one === null) continue
    const { id, name, text: words } = one as Record<string, unknown>
    const label = cleanText(name, 'label')
    const body = cleanPromptText(words)
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id)) continue
    if (label === undefined || body === undefined) continue
    if (found.some(each => each.id === id)) continue
    found.push({ id, name: label, text: body })
  }
  return found.slice(0, MAX_PROMPTS)
}

export const PRESETS = ['Minimal', 'Balanced', 'Everything'] as const
export type Preset = (typeof PRESETS)[number]

// What is shown, never how it looks: colors, sizes, labels, levels and order
// stay. Icons are the person's choice too, but Everything has them all. No
// preset turns a sound or notification on or off: none should start by surprise.
export const presetPrefs = (preset: Preset): Prefs =>
  Object.fromEntries(
    TOGGLES.filter(
      one =>
        one.section !== 'Sounds' &&
        one.section !== 'Notify' &&
        (one.key !== 'show_icons' || preset === 'Everything'),
    ).map(one => [
      one.key,
      preset === 'Everything'
        ? true
        : preset === 'Minimal'
          ? one.isMinimal
          : one.isOn,
    ]),
  )
