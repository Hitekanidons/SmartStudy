// Academic calculation engine.
// Everything here is pure (no I/O) so it can be unit tested.

// ---------------------------------------------------------------------------
// Percent from raw marks
// ---------------------------------------------------------------------------
export function assessmentPercent(obtained, max) {
  if (obtained == null || max == null) return null
  const o = Number(obtained)
  const m = Number(max)
  if (!Number.isFinite(o) || !Number.isFinite(m) || m <= 0) return null
  return (o / m) * 100
}

// ---------------------------------------------------------------------------
// Full summary of a module's assessment structure
// ---------------------------------------------------------------------------
// assessments: [{ id, weighting, mark_obtained, max_mark }]
// Returns:
//   totalWeighting      sum of all weightings in the structure (should equal 100)
//   completedWeighting  sum of weightings for assessments that have a mark
//   completedPoints     sum of (percent * weighting / 100) over completed
//   currentPercent      weighted average of completed assessments (0-100)
//   finalMark           weighted mark when total=100 AND all completed
//   isFinal             true when the final mark is safely determined
//   weightsValid        true when totalWeighting ≈ 100
export function moduleMarkSummary(assessments = []) {
  let totalWeighting = 0
  let completedWeighting = 0
  let completedPoints = 0

  for (const a of assessments) {
    const w = Number(a.weighting) || 0
    totalWeighting += w
    const pct = assessmentPercent(a.mark_obtained, a.max_mark)
    if (pct != null) {
      completedWeighting += w
      completedPoints += pct * (w / 100)
    }
  }

  const weightsValid = Math.abs(totalWeighting - 100) < 0.01
  const isFinal = weightsValid && Math.abs(completedWeighting - 100) < 0.01
  const currentPercent = completedWeighting > 0
    ? completedPoints / (completedWeighting / 100)
    : null
  const finalMark = isFinal ? completedPoints : null

  return {
    totalWeighting,
    completedWeighting,
    completedPoints,
    currentPercent,
    finalMark,
    isFinal,
    weightsValid,
  }
}

// ---------------------------------------------------------------------------
// Credit-weighted average
// ---------------------------------------------------------------------------
// entries: [{ credits, mark }]  — entries with mark == null are skipped
export function creditWeightedAverage(entries = []) {
  let totalCredits = 0
  let weighted = 0
  for (const e of entries) {
    if (e.mark == null || !Number.isFinite(e.mark)) continue
    const c = Number(e.credits) || 0
    if (c <= 0) continue
    totalCredits += c
    weighted += c * e.mark
  }
  return totalCredits > 0 ? weighted / totalCredits : null
}

// ---------------------------------------------------------------------------
// Unweighted average — every included module counts the same
// ---------------------------------------------------------------------------
export function unweightedAverage(entries = []) {
  const valid = entries.filter(e => e.mark != null && Number.isFinite(e.mark))
  if (valid.length === 0) return null
  return valid.reduce((s, e) => s + e.mark, 0) / valid.length
}

// ---------------------------------------------------------------------------
// What-if: recompute module summary with hypothetical percents for some/all
// assessments. percentOverrides is { [assessmentId]: percent (0-100) }.
// Any assessment not in the map keeps its real value.
// ---------------------------------------------------------------------------
export function whatIfModuleMark(assessments = [], percentOverrides = {}) {
  const merged = assessments.map(a => {
    if (percentOverrides && Object.prototype.hasOwnProperty.call(percentOverrides, a.id)) {
      const pct = percentOverrides[a.id]
      if (pct == null || !Number.isFinite(pct)) return a
      return { ...a, mark_obtained: pct, max_mark: 100 }
    }
    return a
  })
  return moduleMarkSummary(merged)
}

// ---------------------------------------------------------------------------
// Marks needed on remaining assessments to reach targetPercent (0-100)
// ---------------------------------------------------------------------------
export function marksNeededForTarget(assessments = [], targetPercent = 95) {
  const s = moduleMarkSummary(assessments)
  if (!s.weightsValid) {
    return { error: 'Assessment weightings do not total 100%.' }
  }
  if (s.isFinal) {
    return { error: 'Module mark is already final.' }
  }
  const remainingWeighting = 100 - s.completedWeighting
  if (remainingWeighting <= 0) {
    return { error: 'No remaining weighted assessments.' }
  }
  const needed = (targetPercent - s.completedPoints) * 100 / remainingWeighting
  return {
    needed,
    remainingWeighting,
    achievable: needed <= 100,
    alreadyAchieved: needed <= 0,
  }
}

// ---------------------------------------------------------------------------
// Highest / lowest among [{ module, mark }] (mark may be null, skipped)
// ---------------------------------------------------------------------------
export function highestLowest(entries = []) {
  const valid = entries.filter(e => e.mark != null && Number.isFinite(e.mark))
  if (valid.length === 0) return { highest: null, lowest: null }
  const sorted = [...valid].sort((a, b) => b.mark - a.mark)
  return { highest: sorted[0], lowest: sorted[sorted.length - 1] }
}

// ---------------------------------------------------------------------------
// Study session hours
// ---------------------------------------------------------------------------
// Priority of "actual" time:
//   1. actual_start + actual_end
//   2. focus_seconds (Focus Timer, kind === 'focus')
//   3. completed + scheduled_start + scheduled_end  (fallback for regular sessions)
export function sessionActualHours(session) {
  if (!session) return 0
  if (session.actual_start && session.actual_end) {
    const h = (new Date(session.actual_end) - new Date(session.actual_start)) / 3_600_000
    return h > 0 ? h : 0
  }
  if (session.kind === 'focus' && session.focus_seconds > 0) {
    return session.focus_seconds / 3600
  }
  if (session.completed && session.scheduled_start && session.scheduled_end) {
    const h = (new Date(session.scheduled_end) - new Date(session.scheduled_start)) / 3_600_000
    return h > 0 ? h : 0
  }
  return 0
}

export function sessionScheduledHours(session) {
  if (!session || session.kind === 'focus') return 0
  if (!session.scheduled_start || !session.scheduled_end) return 0
  const h = (new Date(session.scheduled_end) - new Date(session.scheduled_start)) / 3_600_000
  return h > 0 ? h : 0
}

export function totalActualHours(sessions = []) {
  return sessions.reduce((sum, s) => sum + sessionActualHours(s), 0)
}

export function totalScheduledHours(sessions = []) {
  return sessions.reduce((sum, s) => sum + sessionScheduledHours(s), 0)
}

// Map of ISO date string → actual hours, for the last N days (default 7)
export function hoursByDay(sessions = [], days = 7) {
  const now = new Date()
  const cutoff = new Date(now.getTime() - days * 86_400_000)
  const map = {}
  for (const s of sessions) {
    const h = sessionActualHours(s)
    if (h <= 0) continue
    const ref = s.actual_start || s.scheduled_start || s.created_at
    if (!ref) continue
    const d = new Date(ref)
    if (d < cutoff || d > now) continue
    const key = d.toISOString().slice(0, 10)
    map[key] = (map[key] || 0) + h
  }
  return map
}

// Study consistency — how many of the last N days had any study time
export function studyConsistency(sessions = [], days = 7) {
  const active = new Set()
  const now = new Date()
  const cutoff = new Date(now.getTime() - days * 86_400_000)
  for (const s of sessions) {
    if (sessionActualHours(s) <= 0) continue
    const ref = s.actual_start || s.scheduled_start || s.created_at
    if (!ref) continue
    const d = new Date(ref)
    if (d < cutoff || d > now) continue
    active.add(d.toISOString().slice(0, 10))
  }
  return {
    activeDays: active.size,
    totalDays: days,
    ratio: active.size / days,
  }
}