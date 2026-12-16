import { useEffect, useState, useMemo, useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  BookOpen, Calculator, CalendarClock, ListChecks, GraduationCap,
  Target, Clock, AlertTriangle, CheckCircle2, RefreshCw,
  ChevronRight, Activity,
} from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip,
  CartesianGrid, LineChart, Line, ReferenceLine,
} from 'recharts'
import * as db from '../lib/db'
import {
  moduleMarkSummary, unweightedAverage, creditWeightedAverage,
  sessionActualHours, assessmentPercent,
} from '../utils/calc'
import {
  startOfDay, startOfWeek, endOfDay, isoDate, humanizeDueDate,
  humanizeRelative, formatDuration, daysUntil,
} from '../utils/dates'
import {
  generateRecommendations, overdueAssignments, upcomingDeadlines,
} from '../utils/insights'
import StatCard from '../components/StatCard'
import Loading from '../components/Loading'
import EmptyState from '../components/EmptyState'

export default function Dashboard() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [profile, setProfile] = useState(null)
  const [modules, setModules] = useState([])
  const [assessments, setAssessments] = useState([])
  const [assignments, setAssignments] = useState([])
  const [studySessions, setStudySessions] = useState([])
  const [exams, setExams] = useState([])

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const since = new Date(Date.now() - 60 * 86_400_000).toISOString()
        const [p, m, a, asg, ss, ex] = await Promise.all([
          db.getProfile(),
          db.listAllModules(),
          db.listAllAssessments(),
          db.listAssignments(),
          db.listStudySessions({ from: since }),
          db.listExaminations(),
        ])
        if (!mounted) return
        setProfile(p)
        setModules(m ?? [])
        setAssessments(a ?? [])
        setAssignments(asg ?? [])
        setStudySessions(ss ?? [])
        setExams(ex ?? [])
      } catch (err) {
        if (mounted) setError(err?.message || 'Could not load dashboard.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [refreshKey])

  // ---- Derived data ---------------------------------------------------------

  const { moduleMarks, avgUnweighted, avgWeighted } = useMemo(() => {
    const byModule = new Map()
    for (const a of assessments) {
      if (!byModule.has(a.module_id)) byModule.set(a.module_id, [])
      byModule.get(a.module_id).push(a)
    }
    const moduleMarks = modules.map((m) => {
      const list = byModule.get(m.id) ?? []
      const summary = moduleMarkSummary(list)
      const mark = summary.isFinal ? summary.finalMark : summary.currentPercent
      return {
        moduleId: m.id,
        module: m,
        mark,
        summary,
        isFinal: summary.isFinal,
      }
    })
    const valid = moduleMarks
      .filter((mm) => mm.mark != null)
      .map((mm) => ({ mark: mm.mark, credits: mm.module.credits }))
    return {
      moduleMarks,
      avgUnweighted: unweightedAverage(valid),
      avgWeighted: creditWeightedAverage(valid),
    }
  }, [modules, assessments])

  const target = Number(profile?.target_average) || 95
  const dailyTarget = Number(profile?.daily_study_target_hours) || 7
  const currentAvg = avgUnweighted

  // Study hours
  const now = new Date()
  const todayStart = startOfDay(now).toISOString()
  const todayEnd = endOfDay(now).toISOString()
  const weekStart = startOfWeek(now).toISOString()

  const hoursToday = studySessions
    .filter((s) => {
      const ref = s.actual_start || s.scheduled_start
      return ref && ref >= todayStart && ref <= todayEnd
    })
    .reduce((sum, s) => sum + sessionActualHours(s), 0)

  const hoursWeek = studySessions
    .filter((s) => {
      const ref = s.actual_start || s.scheduled_start
      return ref && ref >= weekStart
    })
    .reduce((sum, s) => sum + sessionActualHours(s), 0)

  // Assignment progress
  const totalAssignments = assignments.length
  const completedAssignments = assignments.filter((a) =>
    ['completed', 'submitted', 'graded'].includes(a.status)
  ).length
  const activeAssignments = assignments.filter(
    (a) => !['completed', 'submitted', 'graded'].includes(a.status)
  ).length

  // Overdue + upcoming
  const overdue = useMemo(() => overdueAssignments(assignments), [assignments])
  const upcoming = useMemo(
    () => upcomingDeadlines(assignments, exams, 14).slice(0, 6),
    [assignments, exams]
  )

  // Prioritised recommendations
  const recommendations = useMemo(
    () =>
      generateRecommendations({
        moduleMarks,
        studySessions,
        assignments,
        exams,
        targetAvg: target,
        dailyTarget,
      }).slice(0, 4),
    [moduleMarks, studySessions, assignments, exams, target, dailyTarget]
  )

  // Chart 1: module performance bar chart
  const moduleChartData = useMemo(
    () =>
      moduleMarks
        .filter((mm) => mm.mark != null)
        .map((mm) => ({
          name: mm.module.code,
          fullName: mm.module.name,
          mark: Number(mm.mark.toFixed(1)),
        })),
    [moduleMarks]
  )

  // Chart 2: study hours over last 14 days
  const studyChartData = useMemo(() => {
    const days = []
    for (let i = 13; i >= 0; i--) {
      const d = new Date()
      d.setHours(0, 0, 0, 0)
      d.setDate(d.getDate() - i)
      days.push(isoDate(d))
    }
    const map = {}
    for (const s of studySessions) {
      const ref = s.actual_start || s.scheduled_start
      if (!ref) continue
      const key = new Date(ref).toISOString().slice(0, 10)
      map[key] = (map[key] || 0) + sessionActualHours(s)
    }
    return days.map((d) => ({
      date: d.slice(5),
      hours: Number((map[d] || 0).toFixed(2)),
    }))
  }, [studySessions])

  // Recent activity feed (last 8)
  const recentActivity = useMemo(() => {
    const items = []
    for (const a of assignments) {
      if (a.status === 'submitted' || a.status === 'graded') {
        const when = a.submitted_at || a.graded_at || a.updated_at
        if (when) {
          items.push({
            when,
            type: 'assignment',
            label: `${a.status === 'graded' ? 'Graded' : 'Submitted'}: ${a.title}`,
          })
        }
      }
    }
    for (const s of studySessions) {
      if (s.completed && (s.actual_end || s.scheduled_end)) {
        const h = sessionActualHours(s)
        items.push({
          when: s.actual_end || s.scheduled_end,
          type: 'study',
          label: `Studied ${formatDuration(h * 60)}${s.title ? ' — ' + s.title : ''}`,
        })
      }
    }
    for (const a of assessments) {
      if (a.mark_obtained != null && a.max_mark > 0) {
        const pct = assessmentPercent(a.mark_obtained, a.max_mark)
        items.push({
          when: a.updated_at || a.due_date,
          type: 'mark',
          label: `${a.title} — ${pct.toFixed(0)}%`,
        })
      }
    }
    return items
      .filter((i) => i.when)
      .sort((a, b) => new Date(b.when) - new Date(a.when))
      .slice(0, 8)
  }, [assignments, studySessions, assessments])

  // ---- Render ---------------------------------------------------------------

  if (loading) return <Loading label="Loading dashboard…" />

  if (error) {
    return (
      <div className="card p-6">
        <div className="flex items-start gap-3 text-red-700">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Could not load dashboard</p>
            <p className="mt-1 text-sm text-gray-600">{error}</p>
          </div>
          <button onClick={refresh} className="btn-secondary">
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      </div>
    )
  }

  const gap = currentAvg != null ? target - currentAvg : null
  const isOnTrack = currentAvg != null && currentAvg >= target

  const avgSublabel = (() => {
    if (currentAvg == null) return 'No marks yet'
    const markedCount = moduleMarks.filter((mm) => mm.mark != null).length
    const partialCount = moduleMarks.filter(
      (mm) => mm.mark != null && !mm.isFinal
    ).length
    const parts = [`${markedCount} marked module${markedCount > 1 ? 's' : ''}`]
    if (
      avgWeighted != null &&
      avgUnweighted != null &&
      Math.abs(avgWeighted - avgUnweighted) > 0.05
    ) {
      parts.push(`credit-weighted ${avgWeighted.toFixed(1)}%`)
    }
    if (partialCount > 0) {
      parts.push(`${partialCount} partial`)
    }
    return parts.join(' · ')
  })()

  const todayStudyPct = dailyTarget > 0 ? (hoursToday / dailyTarget) * 100 : 0
  const weekTarget = dailyTarget * 7
  const weekPct = weekTarget > 0 ? (hoursWeek / weekTarget) * 100 : 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">
            Welcome back
            {profile?.full_name ? ', ' + profile.full_name.split(' ')[0] : ''}
          </h2>
          <p className="text-sm text-gray-500">
            {profile?.institution} · {profile?.qualification}{' '}
            {profile?.academic_year}
          </p>
        </div>
        <button
          onClick={refresh}
          className="btn-secondary self-start sm:self-auto"
        >
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      {/* Top stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Academic average"
          value={currentAvg != null ? `${currentAvg.toFixed(1)}%` : '—'}
          sublabel={avgSublabel}
          tone={currentAvg == null ? 'default' : isOnTrack ? 'good' : 'warn'}
          icon={Calculator}
        />
        <StatCard
          label="Target"
          value={`${target}%`}
          sublabel={
            gap != null
              ? gap > 0
                ? `${gap.toFixed(1)}% to go`
                : gap < 0
                  ? `${Math.abs(gap).toFixed(1)}% above`
                  : 'On target'
              : 'Set in Settings'
          }
          tone={gap == null ? 'default' : gap <= 0 ? 'good' : 'brand'}
          icon={Target}
        />
        <StatCard
          label="Modules"
          value={modules.length}
          sublabel={`${moduleMarks.filter((mm) => mm.mark != null).length} with marks`}
          icon={BookOpen}
        />
        <StatCard
          label="Assignments"
          value={
            totalAssignments === 0
              ? '—'
              : `${completedAssignments}/${totalAssignments}`
          }
          sublabel={
            totalAssignments === 0
              ? 'None yet'
              : activeAssignments > 0
                ? `${activeAssignments} active`
                : 'All done'
          }
          tone={
            totalAssignments === 0
              ? 'default'
              : activeAssignments === 0
                ? 'good'
                : 'brand'
          }
          icon={ListChecks}
        />
      </div>

      {/* Study hours */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                Today's study
              </p>
              <p className="mt-1 text-2xl font-semibold text-gray-900">
                {formatDuration(hoursToday * 60)}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Target: {dailyTarget}h · {Math.min(100, Math.round(todayStudyPct))}%
              </p>
            </div>
            <div className="rounded-lg bg-brand-50 p-2 text-brand-600">
              <Clock className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full ${
                todayStudyPct >= 100
                  ? 'bg-green-500'
                  : todayStudyPct >= 60
                    ? 'bg-brand-500'
                    : 'bg-amber-500'
              }`}
              style={{ width: `${Math.min(100, todayStudyPct)}%` }}
            />
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                This week's study
              </p>
              <p className="mt-1 text-2xl font-semibold text-gray-900">
                {hoursWeek.toFixed(1)}h
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Target: {weekTarget}h/week ·{' '}
                {Math.min(100, Math.round(weekPct))}%
              </p>
            </div>
            <div className="rounded-lg bg-brand-50 p-2 text-brand-600">
              <Activity className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full ${
                weekPct >= 100
                  ? 'bg-green-500'
                  : weekPct >= 60
                    ? 'bg-brand-500'
                    : 'bg-amber-500'
              }`}
              style={{ width: `${Math.min(100, weekPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-900">
              Module performance
            </h3>
            <span className="text-xs text-gray-500">
              {moduleChartData.length} modules
            </span>
          </div>
          {moduleChartData.length === 0 ? (
            <EmptyState
              icon={Calculator}
              title="No marks yet"
              description="Add assessments in Marks to see module performance."
              action={
                <Link to="/marks" className="btn-primary">
                  Go to Marks
                </Link>
              }
            />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={moduleChartData}
                  margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11 }}
                    stroke="#9ca3af"
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11 }}
                    stroke="#9ca3af"
                  />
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
          )}
        </div>

        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-900">
              Study hours · last 14 days
            </h3>
            <span className="text-xs text-gray-500">
              Daily target: {dailyTarget}h
            </span>
          </div>
          {studyChartData.every((d) => d.hours === 0) ? (
            <EmptyState
              icon={CalendarClock}
              title="No study sessions yet"
              description="Schedule and complete study sessions in Planner."
              action={
                <Link to="/planner" className="btn-primary">
                  Go to Planner
                </Link>
              }
            />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={studyChartData}
                  margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11 }}
                    stroke="#9ca3af"
                  />
                  <YAxis tick={{ fontSize: 11 }} stroke="#9ca3af" />
                  <Tooltip formatter={(v) => [`${v}h`, 'Studied']} />
                  <ReferenceLine
                    y={dailyTarget}
                    stroke="#16a34a"
                    strokeDasharray="4 4"
                  />
                  <Line
                    type="monotone"
                    dataKey="hours"
                    stroke="#2563eb"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Priorities + deadlines */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-900">
              Today's priorities
            </h3>
            {overdue.length > 0 && (
              <span className="badge bg-red-100 text-red-700">
                {overdue.length} overdue
              </span>
            )}
          </div>
          {recommendations.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-4 text-sm text-green-700">
              <CheckCircle2 className="h-4 w-4" />
              Nothing urgent — keep up the steady work.
            </div>
          ) : (
            <ul className="space-y-3">
              {recommendations.map((r, i) => {
                const colors = {
                  urgent: 'border-red-200 bg-red-50 text-red-800',
                  high: 'border-amber-200 bg-amber-50 text-amber-800',
                  medium: 'border-brand-200 bg-brand-50 text-brand-800',
                  low: 'border-gray-200 bg-gray-50 text-gray-700',
                }
                return (
                  <li
                    key={i}
                    className={`rounded-lg border px-3 py-2 ${
                      colors[r.priority] ?? colors.low
                    }`}
                  >
                    <p className="text-sm font-medium">{r.title}</p>
                    <p className="mt-0.5 text-xs opacity-90">{r.message}</p>
                    <p className="mt-1 text-[11px] italic opacity-75">
                      {r.reasoning}
                    </p>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-900">
              Upcoming (next 14 days)
            </h3>
            <Link
              to="/tasks"
              className="flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
            >
              All tasks <ChevronRight className="h-3 w-3" />
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <p className="rounded-lg bg-gray-50 px-3 py-4 text-sm text-gray-500">
              No deadlines in the next 14 days.
            </p>
          ) : (
            <ul className="space-y-2">
              {upcoming.map((u) => {
                const d = daysUntil(u.due)
                const tone =
                  d < 0
                    ? 'text-red-600'
                    : d <= 1
                      ? 'text-amber-600'
                      : 'text-gray-700'
                return (
                  <li
                    key={`${u.type}-${u.id}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-gray-100 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {u.type === 'exam' ? (
                        <GraduationCap className="h-4 w-4 shrink-0 text-purple-600" />
                      ) : (
                        <ListChecks className="h-4 w-4 shrink-0 text-brand-600" />
                      )}
                      <span className="truncate text-sm text-gray-900">
                        {u.title}
                      </span>
                    </div>
                    <span className={`shrink-0 text-xs font-medium ${tone}`}>
                      {humanizeDueDate(u.due)}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Recent activity */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-900">
            Recent activity
          </h3>
          <span className="text-xs text-gray-500">Last 8 events</span>
        </div>
        {recentActivity.length === 0 ? (
          <p className="rounded-lg bg-gray-50 px-3 py-4 text-sm text-gray-500">
            No activity yet — start with a study session, an assignment, or a
            mark.
          </p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {recentActivity.map((item, i) => (
              <li key={i} className="flex items-center gap-3 py-2">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    item.type === 'mark'
                      ? 'bg-blue-500'
                      : item.type === 'assignment'
                        ? 'bg-amber-500'
                        : 'bg-brand-500'
                  }`}
                />
                <p className="flex-1 truncate text-sm text-gray-800">
                  {item.label}
                </p>
                <span className="shrink-0 text-xs text-gray-400">
                  {humanizeRelative(item.when)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}