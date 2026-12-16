import { useEffect, useState, useMemo, useCallback } from 'react'
import {
  BarChart3, RefreshCw, AlertTriangle, Download, Printer,
  TrendingUp, Clock, ListChecks, Target, Calculator as CalcIcon,
  Trophy,
} from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip,
  CartesianGrid, LineChart, Line, ReferenceLine,
} from 'recharts'
import * as db from '../lib/db'
import {
  moduleMarkSummary, unweightedAverage, creditWeightedAverage,
  sessionActualHours, studyConsistency, highestLowest,
} from '../utils/calc'
import { startOfDay, startOfMonth, isoDate, formatDate, formatDuration } from '../utils/dates'
import Loading from '../components/Loading'
import EmptyState from '../components/EmptyState'

const RANGES = [
  { value: 'month', label: 'This month' },
  { value: 'semester', label: 'Last 6 months' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
]

const TERMINAL = ['completed', 'submitted', 'graded']

function rangeStart(range) {
  const now = new Date()
  if (range === 'month') return startOfMonth(now)
  if (range === 'semester') return startOfDay(new Date(now.getTime() - 180 * 86_400_000))
  if (range === 'year') return startOfDay(new Date(now.getFullYear(), 0, 1))
  return null
}

function toCSV(rows) {
  if (!rows || rows.length === 0) return ''
  const headers = Object.keys(rows[0])
  const esc = (v) => {
    if (v == null) return ''
    const s = String(v)
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
    return s
  }
  return [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => esc(r[h])).join(',')),
  ].join('\n')
}

function downloadText(filename, text, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export default function Reports() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [range, setRange] = useState('month')
  const [profile, setProfile] = useState(null)
  const [modules, setModules] = useState([])
  const [assessments, setAssessments] = useState([])
  const [assignments, setAssignments] = useState([])
  const [sessions, setSessions] = useState([])
  const [goals, setGoals] = useState([])

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [p, mods, ass, asg, ss, gls] = await Promise.all([
          db.getProfile(),
          db.listAllModules(),
          db.listAllAssessments(),
          db.listAssignments(),
          db.listStudySessions(),
          db.listGoals(),
        ])
        if (!mounted) return
        setProfile(p)
        setModules(mods ?? [])
        setAssessments(ass ?? [])
        setAssignments(asg ?? [])
        setSessions(ss ?? [])
        setGoals(gls ?? [])
      } catch (err) {
        if (mounted) setError(err?.message || 'Could not load reports.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [refreshKey])

  const target = Number(profile?.target_average) || 95
  const dailyTarget = Number(profile?.daily_study_target_hours) || 7
  const cutoff = rangeStart(range)
  const since = cutoff ? cutoff.toISOString() : null

  // Filtered sessions
  const sessionsInRange = useMemo(() => {
    if (!since) return sessions
    return sessions.filter((s) => {
      const ref = s.actual_start || s.scheduled_start
      return ref && ref >= since
    })
  }, [sessions, since])

  // Module performance
  const modulePerformance = useMemo(() => {
    const byMod = new Map()
    for (const a of assessments) {
      if (!byMod.has(a.module_id)) byMod.set(a.module_id, [])
      byMod.get(a.module_id).push(a)
    }
    return modules.map((m) => {
      const list = byMod.get(m.id) ?? []
      const s = moduleMarkSummary(list)
      const mark = s.isFinal ? s.finalMark : s.currentPercent
      return {
        moduleId: m.id,
        code: m.code,
        name: m.name,
        credits: m.credits,
        mark,
        isFinal: s.isFinal,
        weightsValid: s.weightsValid,
      }
    })
  }, [modules, assessments])

  const validMarks = modulePerformance.filter((m) => m.mark != null)
  const avgUnweighted = unweightedAverage(validMarks.map((m) => ({ mark: m.mark })))
  const avgWeighted = creditWeightedAverage(
    validMarks.map((m) => ({ mark: m.mark, credits: m.credits }))
  )
  const hl = highestLowest(validMarks.map((m) => ({ module: m, mark: m.mark })))

  // Study productivity
  const studyStats = useMemo(() => {
    const totalHours = sessionsInRange.reduce((sum, s) => sum + sessionActualHours(s), 0)
    const byModule = new Map()
    for (const s of sessionsInRange) {
      if (!s.module_id) continue
      byModule.set(s.module_id, (byModule.get(s.module_id) ?? 0) + sessionActualHours(s))
    }
    const moduleHours = modules
      .map((m) => ({ module: m, hours: byModule.get(m.id) ?? 0 }))
      .filter((x) => x.hours > 0)
      .sort((a, b) => b.hours - a.hours)
    const consistency = studyConsistency(sessionsInRange, range === 'month' ? 30 : 90)
    return {
      totalHours,
      topModules: moduleHours.slice(0, 5),
      consistency,
      mostStudied: moduleHours[0] ?? null,
      leastStudied: moduleHours.length > 0 ? moduleHours[moduleHours.length - 1] : null,
    }
  }, [sessionsInRange, modules, range])

  // Assignments summary
  const assignStats = useMemo(() => {
    const counts = {
      not_started: 0, in_progress: 0, completed: 0, submitted: 0, graded: 0,
    }
    for (const a of assignments) {
      if (counts[a.status] != null) counts[a.status] += 1
    }
    const total = assignments.length
    const done = counts.completed + counts.submitted + counts.graded
    return { counts, total, done, pct: total > 0 ? (done / total) * 100 : 0 }
  }, [assignments])

  // Goals summary
  const goalStats = useMemo(() => {
    const active = goals.filter((g) => g.status === 'active')
    const completed = goals.filter((g) => g.status === 'completed')
    const avgProgress = active.length > 0
      ? active.reduce((sum, g) => {
          if (!g.target_value || g.target_value <= 0) return sum
          return sum + Math.min(100, (Number(g.current_value) / Number(g.target_value)) * 100)
        }, 0) / active.length
      : 0
    return { active: active.length, completed: completed.length, avgProgress }
  }, [goals])

  // Chart data — study hours per day over the range (last N days)
  const studyChartData = useMemo(() => {
    const days = range === 'month' ? 30 : range === 'semester' ? 180 : range === 'year' ? 365 : 90
    const cap = Math.min(days, 90) // keep chart readable
    const out = []
    for (let i = cap - 1; i >= 0; i--) {
      const d = new Date()
      d.setHours(0, 0, 0, 0)
      d.setDate(d.getDate() - i)
      out.push(isoDate(d))
    }
    const map = {}
    for (const s of sessionsInRange) {
      const ref = s.actual_start || s.scheduled_start
      if (!ref) continue
      const key = new Date(ref).toISOString().slice(0, 10)
      map[key] = (map[key] || 0) + sessionActualHours(s)
    }
    return out.map((d) => ({
      date: d.slice(5),
      hours: Number((map[d] || 0).toFixed(2)),
    }))
  }, [sessionsInRange, range])

  const moduleChartData = validMarks
    .map((m) => ({ name: m.code, fullName: m.name, mark: Number(m.mark.toFixed(1)) }))
    .sort((a, b) => b.mark - a.mark)

  // CSV exports
  const exportModulesCSV = () => {
    const rows = modulePerformance.map((m) => ({
      code: m.code,
      name: m.name,
      credits: m.credits,
      current_mark: m.mark != null ? m.mark.toFixed(2) : '',
      is_final: m.isFinal ? 'yes' : 'no',
      weightings_valid: m.weightsValid ? 'yes' : 'no',
    }))
    downloadText(`module-performance-${isoDate()}.csv`, toCSV(rows))
  }

  const exportStudyCSV = () => {
    const rows = sessionsInRange.map((s) => ({
      date: isoDate(s.actual_start || s.scheduled_start || s.created_at),
      kind: s.kind,
      module_id: s.module_id ?? '',
      title: s.title ?? '',
      topic: s.topic ?? '',
      scheduled_start: s.scheduled_start ?? '',
      scheduled_end: s.scheduled_end ?? '',
      actual_start: s.actual_start ?? '',
      actual_end: s.actual_end ?? '',
      focus_seconds: s.focus_seconds ?? 0,
      completed: s.completed ? 'yes' : 'no',
      hours: sessionActualHours(s).toFixed(2),
    }))
    downloadText(`study-sessions-${isoDate()}.csv`, toCSV(rows))
  }

  const exportAssignmentsCSV = () => {
    const rows = assignments.map((a) => ({
      title: a.title,
      status: a.status,
      priority: a.priority,
      due_date: a.due_date ?? '',
      progress: a.progress ?? 0,
      submitted_at: a.submitted_at ?? '',
      graded_at: a.graded_at ?? '',
    }))
    downloadText(`assignments-${isoDate()}.csv`, toCSV(rows))
  }

  const handlePrint = () => {
    const original = document.title
    document.title = `HitekaniSmartStudy report ${isoDate()}`
    window.print()
    document.title = original
  }

  if (loading) return <Loading label="Loading reports…" />

  if (error) {
    return (
      <div className="card p-6">
        <div className="flex items-start gap-3 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Could not load reports</p>
            <p className="mt-1 text-sm text-gray-600">{error}</p>
          </div>
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Reports</h2>
          <p className="text-sm text-gray-500">
            Academic performance, study productivity, and progress.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="input sm:w-48"
          >
            {RANGES.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button onClick={handlePrint} className="btn-secondary">
            <Printer className="h-4 w-4" /> Print / PDF
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
            Average
          </p>
          <p className="mt-1 text-2xl font-semibold text-gray-900">
            {avgUnweighted != null ? `${avgUnweighted.toFixed(1)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {avgWeighted != null && avgUnweighted != null &&
             Math.abs(avgWeighted - avgUnweighted) > 0.05
              ? `Credit-weighted ${avgWeighted.toFixed(1)}%`
              : `${validMarks.length} module${validMarks.length === 1 ? '' : 's'} with marks`}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
            Study hours
          </p>
          <p className="mt-1 text-2xl font-semibold text-gray-900">
            {studyStats.totalHours.toFixed(1)}h
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {RANGES.find((r) => r.value === range)?.label}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
            Assignments done
          </p>
          <p className="mt-1 text-2xl font-semibold text-gray-900">
            {assignStats.done}/{assignStats.total}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {Math.round(assignStats.pct)}% complete
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
            Goals
          </p>
          <p className="mt-1 text-2xl font-semibold text-gray-900">
            {goalStats.active} active
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {goalStats.completed} completed
          </p>
        </div>
      </div>

      {/* Module performance */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-900">
            Module performance
          </h3>
          {validMarks.length > 0 && (
            <button onClick={exportModulesCSV} className="btn-secondary text-xs">
              <Download className="h-3 w-3" /> CSV
            </button>
          )}
        </div>
        {validMarks.length === 0 ? (
          <EmptyState
            icon={CalcIcon}
            title="No marks yet"
            description="Record assessments in Marks to see performance here."
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <p className="text-xs text-gray-500">Highest</p>
                <p className="mt-0.5 truncate text-sm font-medium text-gray-900">
                  {hl.highest
                    ? `${hl.highest.module.code} · ${hl.highest.mark.toFixed(1)}%`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Lowest</p>
                <p className="mt-0.5 truncate text-sm font-medium text-gray-900">
                  {hl.lowest
                    ? `${hl.lowest.module.code} · ${hl.lowest.mark.toFixed(1)}%`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Above target ({target}%)</p>
                <p className="mt-0.5 text-sm font-medium text-gray-900">
                  {validMarks.filter((m) => m.mark >= target).length} of {validMarks.length}
                </p>
              </div>
            </div>

            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={moduleChartData}
                  margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#9ca3af" />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} stroke="#9ca3af" />
                  <Tooltip
                    formatter={(v) => [`${v}%`, 'Mark']}
                    labelFormatter={(label, payload) =>
                      payload?.[0]?.payload?.fullName ?? label
                    }
                  />
                  <ReferenceLine
                    y={target}
                    stroke="#16a34a"
                    strokeDasharray="4 4"
                    label={{
                      value: `Target ${target}%`,
                      position: 'insideTopRight',
                      fontSize: 10,
                      fill: '#16a34a',
                    }}
                  />
                  <Bar dataKey="mark" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Module</th>
                    <th className="py-2 pr-3 text-right">Credits</th>
                    <th className="py-2 pr-3 text-right">Mark</th>
                    <th className="py-2 pr-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {modulePerformance
                    .sort((a, b) => (b.mark ?? -1) - (a.mark ?? -1))
                    .map((m) => (
                      <tr key={m.moduleId} className="border-b border-gray-100 last:border-0">
                        <td className="py-2 pr-3 font-medium text-gray-900">{m.code}</td>
                        <td className="py-2 pr-3 text-gray-700">{m.name}</td>
                        <td className="py-2 pr-3 text-right text-gray-600">{m.credits}</td>
                        <td className="py-2 pr-3 text-right font-medium text-gray-900">
                          {m.mark != null ? `${m.mark.toFixed(1)}%` : '—'}
                        </td>
                        <td className="py-2 pr-3 text-xs">
                          {!m.weightsValid
                            ? <span className="text-amber-600">Invalid weightings</span>
                            : m.isFinal
                              ? <span className="text-green-600">Final</span>
                              : m.mark != null
                                ? <span className="text-brand-600">Provisional</span>
                                : <span className="text-gray-400">No marks</span>}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Study productivity */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            <Clock className="h-4 w-4" /> Study productivity
          </h3>
          {sessionsInRange.length > 0 && (
            <button onClick={exportStudyCSV} className="btn-secondary text-xs">
              <Download className="h-3 w-3" /> CSV
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <p className="text-xs text-gray-500">Total hours</p>
            <p className="mt-0.5 text-lg font-semibold text-gray-900">
              {studyStats.totalHours.toFixed(1)}h
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500">Consistency</p>
            <p className="mt-0.5 text-lg font-semibold text-gray-900">
              {Math.round(studyStats.consistency.ratio * 100)}%
            </p>
            <p className="text-xs text-gray-500">
              {studyStats.consistency.activeDays}/{studyStats.consistency.totalDays} days
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500">Most studied</p>
            <p className="mt-0.5 truncate text-sm font-medium text-gray-900">
              {studyStats.mostStudied
                ? `${studyStats.mostStudied.module.code} · ${studyStats.mostStudied.hours.toFixed(1)}h`
                : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500">Least studied</p>
            <p className="mt-0.5 truncate text-sm font-medium text-gray-900">
              {studyStats.leastStudied
                ? `${studyStats.leastStudied.module.code} · ${studyStats.leastStudied.hours.toFixed(1)}h`
                : '—'}
            </p>
          </div>
        </div>

        {studyChartData.every((d) => d.hours === 0) ? (
          <div className="mt-4">
            <EmptyState
              icon={Clock}
              title="No study sessions in this range"
              description="Complete some study sessions to see trends."
            />
          </div>
        ) : (
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={studyChartData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="#9ca3af" interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 11 }} stroke="#9ca3af" />
                <Tooltip formatter={(v) => [`${v}h`, 'Studied']} />
                <ReferenceLine y={dailyTarget} stroke="#16a34a" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="hours" stroke="#2563eb" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Assignments */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            <ListChecks className="h-4 w-4" /> Assignments
          </h3>
          {assignments.length > 0 && (
            <button onClick={exportAssignmentsCSV} className="btn-secondary text-xs">
              <Download className="h-3 w-3" /> CSV
            </button>
          )}
        </div>
        {assignments.length === 0 ? (
          <p className="rounded-lg bg-gray-50 px-3 py-4 text-sm text-gray-500">
            No assignments recorded yet.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {['not_started', 'in_progress', 'completed', 'submitted', 'graded'].map((s) => (
              <div key={s}>
                <p className="text-xs capitalize text-gray-500">
                  {s.replace('_', ' ')}
                </p>
                <p className="mt-0.5 text-lg font-semibold text-gray-900">
                  {assignStats.counts[s]}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Goals progress */}
      {goals.length > 0 && (
        <div className="card p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900">
            <Target className="h-4 w-4" /> Goals overview
          </h3>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <p className="text-xs text-gray-500">Active</p>
              <p className="mt-0.5 text-lg font-semibold text-gray-900">{goalStats.active}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Completed</p>
              <p className="mt-0.5 text-lg font-semibold text-gray-900">{goalStats.completed}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Avg progress</p>
              <p className="mt-0.5 text-lg font-semibold text-gray-900">
                {goalStats.active > 0 ? `${Math.round(goalStats.avgProgress)}%` : '—'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}