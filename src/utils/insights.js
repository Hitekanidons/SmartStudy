// Academic insights engine — derives observations and recommendations
// strictly from real records. Never invents data.

import {
  sessionActualHours,
  moduleMarkSummary,
  assessmentPercent,
} from './calc'
import { startOfWeek } from './dates'

// ---------------------------------------------------------------------------
// Weak / strong modules against the target
// ---------------------------------------------------------------------------
// moduleMarks: [{ moduleId, module, mark: number|null }]
export function identifyWeakModules(moduleMarks = [], target = 95) {
  return moduleMarks
    .filter(m => m.mark != null && m.mark < target)
    .sort((a, b) => a.mark - b.mark)
}

export function identifyStrongModules(moduleMarks = [], target = 95) {
  return moduleMarks
    .filter(m => m.mark != null && m.mark >= target)
    .sort((a, b) => b.mark - a.mark)
}

// ---------------------------------------------------------------------------
// Declining performance — compare the two most recent scored assessments
// with the two before them, per module.
// assessmentsByModule: { [moduleId]: Assessment[] }
// ---------------------------------------------------------------------------
export function detectDecliningPerformance(assessmentsByModule = {}) {
  const declining = []
  for (const [moduleId, assessments] of Object.entries(assessmentsByModule)) {
    const scored = (assessments || [])
      .filter(a => a.mark_obtained != null && a.max_mark > 0 && a.due_date)
      .sort((a, b) => new Date(b.due_date) - new Date(a.due_date))
    if (scored.length < 4) continue
    const recent = scored.slice(0, 2)
    const previous = scored.slice(2, 4)
    const avg = arr => arr.reduce((s, a) => s + assessmentPercent(a.mark_obtained, a.max_mark), 0) / arr.length
    const recentAvg = avg(recent)
    const previousAvg = avg(previous)
    const drop = previousAvg - recentAvg
    if (drop >= 5) {
      declining.push({ moduleId, previousAvg, recentAvg, drop })
    }
  }
  return declining
}

// ---------------------------------------------------------------------------
// Overdue assignments — not in a terminal state and past due
// ---------------------------------------------------------------------------
const TERMINAL_STATUSES = new Set(['completed', 'submitted', 'graded'])

export function overdueAssignments(assignments = []) {
  const now = new Date()
  return assignments.filter(a =>
    a.due_date &&
    !TERMINAL_STATUSES.has(a.status) &&
    new Date(a.due_date) < now
  )
}

// ---------------------------------------------------------------------------
// Upcoming deadlines within N days (default 7)
// ---------------------------------------------------------------------------
export function upcomingDeadlines(assignments = [], exams = [], daysAhead = 7) {
  const now = new Date()
  const cutoff = new Date(now.getTime() + daysAhead * 86_400_000)
  const items = []
  for (const a of assignments) {
    if (!a.due_date) continue
    if (TERMINAL_STATUSES.has(a.status)) continue
    const d = new Date(a.due_date)
    if (d >= now && d <= cutoff) {
      items.push({
        type: 'assignment',
        id: a.id,
        title: a.title,
        due: a.due_date,
        moduleId: a.module_id,
      })
    }
  }
  for (const e of exams) {
    if (!e.exam_date) continue
    const d = new Date(e.exam_date)
    if (d >= now && d <= cutoff) {
      items.push({
        type: 'exam',
        id: e.id,
        title: e.venue ? `Exam (${e.venue})` : 'Exam',
        due: e.exam_date,
        moduleId: e.module_id,
      })
    }
  }
  return items.sort((a, b) => new Date(a.due) - new Date(b.due))
}

// ---------------------------------------------------------------------------
// Prioritised recommendations
// ---------------------------------------------------------------------------
export function generateRecommendations({
  moduleMarks = [],
  studySessions = [],
  assignments = [],
  exams = [],
  targetAvg = 95,
  dailyTarget = 7,
} = {}) {
  const recs = []

  const overdue = overdueAssignments(assignments)
  if (overdue.length > 0) {
    recs.push({
      type: 'overdue',
      priority: 'urgent',
      title: `${overdue.length} overdue assignment${overdue.length > 1 ? 's' : ''}`,
      message:
        'Prioritise: ' +
        overdue.slice(0, 2).map(a => a.title).join(', ') +
        (overdue.length > 2 ? `, +${overdue.length - 2} more` : '') + '.',
      reasoning:
        'Overdue work directly affects module marks and increases academic risk. Clear it first.',
    })
  }

  const weak = identifyWeakModules(moduleMarks, targetAvg)
  if (weak.length > 0) {
    const worst = weak.slice(0, 2)
    recs.push({
      type: 'weak_module',
      priority: 'high',
      title: `${weak.length} module${weak.length > 1 ? 's' : ''} below the ${targetAvg}% target`,
      message: 'Focus study time on: ' +
        worst.map(m => `${m.module?.name ?? 'Module'} (${m.mark.toFixed(1)}%)`).join(', ') + '.',
      reasoning:
        'These modules are below your target average. Improving the weakest ones has the largest impact on your overall average.',
    })
  }

  const soon = upcomingDeadlines(assignments, exams, 3)
  if (soon.length > 0) {
    recs.push({
      type: 'upcoming',
      priority: 'high',
      title: `${soon.length} deadline${soon.length > 1 ? 's' : ''} within 3 days`,
      message: 'Prepare for: ' + soon.slice(0, 2).map(u => u.title).join(', ') + '.',
      reasoning:
        'Deadlines within 3 days need immediate attention to avoid last-minute work and quality drops.',
    })
  }

  const weekStart = startOfWeek()
  const hoursThisWeek = studySessions
    .filter(s => {
      const ref = s.actual_start || s.scheduled_start
      return ref && new Date(ref) >= weekStart
    })
    .reduce((sum, s) => sum + sessionActualHours(s), 0)

  const dayOfWeek = new Date().getDay() === 0 ? 7 : new Date().getDay()
  const expectedByNow = dailyTarget * dayOfWeek
  if (hoursThisWeek < expectedByNow * 0.7) {
    recs.push({
      type: 'study_time',
      priority: 'medium',
      title: 'Study hours behind pace',
      message:
        `${hoursThisWeek.toFixed(1)}h studied this week vs ${expectedByNow.toFixed(1)}h expected by now ` +
        `(target ${(dailyTarget * 7).toFixed(0)}h/week).`,
      reasoning:
        `You are tracking behind your ${dailyTarget}h daily target. Add sessions to close the gap.`,
    })
  }

  const order = { urgent: 0, high: 1, medium: 2, low: 3 }
  return recs.sort((a, b) => (order[a.priority] ?? 99) - (order[b.priority] ?? 99))
}

// ---------------------------------------------------------------------------
// Weekly review snapshot
// ---------------------------------------------------------------------------
export function weeklyReview({
  studySessions = [],
  assignments = [],
  moduleMarks = [],
  targetAvg = 95,
  dailyTarget = 7,
} = {}) {
  const weekStart = startOfWeek()
  const weekEnd = new Date(weekStart.getTime() + 7 * 86_400_000)

  const hoursStudied = studySessions
    .filter(s => {
      const ref = s.actual_start || s.scheduled_start
      if (!ref) return false
      const d = new Date(ref)
      return d >= weekStart && d < weekEnd
    })
    .reduce((sum, s) => sum + sessionActualHours(s), 0)

  const tasksCompleted = assignments.filter(a =>
    a.status === 'completed' || a.status === 'submitted' || a.status === 'graded'
  ).length

  const assignmentsDue = assignments.filter(a => {
    if (!a.due_date) return false
    if (a.status === 'submitted' || a.status === 'graded') return false
    const d = new Date(a.due_date)
    return d >= weekStart && d < weekEnd
  }).length

  const validMarks = moduleMarks.filter(m => m.mark != null)
  const currentAvg = validMarks.length
    ? validMarks.reduce((s, m) => s + m.mark, 0) / validMarks.length
    : null

  const targetProgress = currentAvg != null
    ? { current: currentAvg, target: targetAvg, gap: targetAvg - currentAvg }
    : null

  const priorities = []
  if (assignmentsDue > 0) {
    priorities.push(`Complete ${assignmentsDue} assignment${assignmentsDue > 1 ? 's' : ''} due this week`)
  }
  const weak = identifyWeakModules(moduleMarks, targetAvg)
  if (weak.length > 0) {
    priorities.push(`Focus study on ${weak[0].module?.name ?? 'weak modules'}`)
  }
  const weekTarget = dailyTarget * 7
  if (hoursStudied < weekTarget * 0.7) {
    priorities.push(`Increase study time to reach ${weekTarget}h weekly target`)
  }

  return {
    weekStart,
    hoursStudied,
    weekTargetHours: weekTarget,
    tasksCompleted,
    assignmentsDue,
    currentAvg,
    targetProgress,
    priorities,
  }
}

// Re-export moduleMarkSummary for convenience when pages already import
// from insights.js — the mark layer is often used together with insights.
export { moduleMarkSummary }