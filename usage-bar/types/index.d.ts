export type Tick = number

export type LastTurn = {
  durationMs: number
  endedAt: number
  /** Absent when the turn had no counted response (an interrupt, an API error). */
  model?: string
  /** Share of the turn's input tokens read from the cache, 0 to 100. */
  cachePercent?: number
  /** Claude Code's local estimate, from the turn's start to its end. */
  costUsd?: number
}

export type Work = {
  startedAt: number
  turnId: string
  /** The session's estimated cost as the turn began. */
  costUsd?: number
  /** Tool calls the main conversation made this turn. */
  tools: number
  running: { id: string; tool: string }[]
}

/** The main conversation's tools, since the session began or was cleared. */
export type ToolTotals = {
  since: number
  tools: Record<string, { count: number; failed: number }>
}

export type Git = {
  branch: string | null
  root: string
  /** Absent where Claude Code does not answer for the folder (not trusted). */
  files?: number
  unpublished?: number
  /** Lines in tracked files against the last commit. */
  added?: number
  removed?: number
}

/** Agents seen active, and when those that have ended did. */
export type AgentLog = Record<
  string,
  {
    description: string
    type: string
    endedAt?: number
    hasFailed?: boolean
  }
>

export type Project = { name?: string; icon?: string; color?: string }

/** By folder: a repository's root, else the session's folder. */
export type Projects = Record<string, Project>

export type Day = {
  date: string
  turns: number
  tokens: number
  costUsd: number
}

export type Gpu = {
  use: number
  memoryUsed: number
  memoryTotal: number
  temperature: number
}

export type Disk = { drive: string; total: number; free: number }

export type System = {
  /** CPU use, 0 to 100; absent where it was not asked for. */
  cpu?: number
  ramUsed: number
  ramTotal: number
  /** Every fixed drive Windows had ready, in its order. */
  disks: Disk[]
}

export type Category = { name: string; tokens: number }

export type Prompt = { id: string; name: string; text: string }

/** The last limits any session was told, kept in the mod's store. */
export type SavedLimits = {
  savedAt: number
  limits: { kind: string; percentUsed: number; resetsAt?: string }[]
}

/** What the settings panel changed, by option name; the rest is as configured. */
export type Prefs = Record<string, boolean | number | string>

/** The highest alert already shown for each limit: 0 none, 1 warning, 2 high. */
export type Alerted = Record<string, number>

declare module 'claude-code' {
  interface PluginState {
    'usage-bar': {
      tick: Tick
      lastTurn: Shaped<LastTurn | null>
      recentTurns: Shaped<LastTurn[]>
      work: Shaped<Work | null>
      toolTotals: Shaped<ToolTotals | null>
      git: Shaped<Git | null>
      agentLog: Shaped<AgentLog>
      projects: Shaped<Projects>
      days: Shaped<Day[]>
      gpu: Shaped<Gpu | null>
      system: Shaped<System | null>
      breakdown: Shaped<Category[]>
      alerted: Shaped<Alerted>
      prefs: Shaped<Prefs>
      prompts: Shaped<Prompt[]>
      confirmDelete: string | null
      costMark: number | null
      budgetAlerted: boolean
      confirmStop: string | null
      section: string
      isCompact: boolean
      isDetailsOpen: boolean
    }
  }
}
