import { describe, it, expect } from 'vitest'
import {
  assessmentPercent,
  moduleMarkSummary,
  whatIfModuleMark,
  marksNeededForTarget,
  creditWeightedAverage,
  unweightedAverage,
  highestLowest,
  sessionActualHours,
  sessionScheduledHours,
  studyConsistency,
} from './calc'

describe('assessmentPercent', () => {
  it('computes percent from marks', () => {
    expect(assessmentPercent(75, 100)).toBe(75)
    expect(assessmentPercent(45, 50)).toBe(90)
  })
  it('returns null for invalid input', () => {
    expect(assessmentPercent(null, 100)).toBeNull()
    expect(assessmentPercent(50, 0)).toBeNull()
    expect(assessmentPercent(50, null)).toBeNull()
  })
})

describe('moduleMarkSummary', () => {
  it('computes current weighted percent from completed assessments', () => {
    const r = moduleMarkSummary([
      { weighting: 40, mark_obtained: 80, max_mark: 100 },
      { weighting: 60, mark_obtained: null, max_mark: null },
    ])
    expect(r.currentPercent).toBe(80)
    expect(r.isFinal).toBe(false)
    expect(r.weightsValid).toBe(true)
  })
  it('marks module final only when all weightings complete AND sum to 100', () => {
    const r = moduleMarkSummary([
      { weighting: 50, mark_obtained: 90, max_mark: 100 },
      { weighting: 50, mark_obtained: 80, max_mark: 100 },
    ])
    expect(r.isFinal).toBe(true)
    expect(r.finalMark).toBeCloseTo(85, 2)
  })
  it('flags invalid total weightings', () => {
    const r = moduleMarkSummary([{ weighting: 40, mark_obtained: 80, max_mark: 100 }])
    expect(r.weightsValid).toBe(false)
    expect(r.isFinal).toBe(false)
    expect(r.finalMark).toBeNull()
  })
})

describe('whatIfModuleMark', () => {
  it('uses overrides in place of recorded marks', () => {
    const list = [
      { id: 'a', weighting: 50, mark_obtained: 60, max_mark: 100 },
      { id: 'b', weighting: 50, mark_obtained: null, max_mark: null },
    ]
    const r = whatIfModuleMark(list, { b: 100 })
    expect(r.isFinal).toBe(true)
    expect(r.finalMark).toBeCloseTo(80, 2)
  })
})

describe('marksNeededForTarget', () => {
  it('calculates needed percent on remaining weighting', () => {
    const r = marksNeededForTarget([
      { weighting: 50, mark_obtained: 80, max_mark: 100 },
      { weighting: 50, mark_obtained: null, max_mark: null },
    ], 90)
    expect(r.needed).toBeCloseTo(100, 2)
    expect(r.achievable).toBe(true)
  })
  it('errors when weightings do not total 100', () => {
    const r = marksNeededForTarget([{ weighting: 40, mark_obtained: 80, max_mark: 100 }], 95)
    expect(r.error).toBeDefined()
  })
  it('flags impossible targets', () => {
    const r = marksNeededForTarget([
      { weighting: 50, mark_obtained: 50, max_mark: 100 },
      { weighting: 50, mark_obtained: null, max_mark: null },
    ], 95)
    expect(r.achievable).toBe(false)
  })
})

describe('creditWeightedAverage', () => {
  it('weights by credits', () => {
    const r = creditWeightedAverage([
      { mark: 80, credits: 12 },
      { mark: 90, credits: 24 },
    ])
    expect(r).toBeCloseTo(86.67, 1)
  })
  it('returns null when nothing valid', () => {
    expect(creditWeightedAverage([])).toBeNull()
  })
})

describe('unweightedAverage', () => {
  it('averages marks equally', () => {
    expect(unweightedAverage([{ mark: 80 }, { mark: 90 }])).toBe(85)
  })
  it('ignores nulls', () => {
    expect(unweightedAverage([{ mark: 80 }, { mark: null }])).toBe(80)
  })
})

describe('highestLowest', () => {
  it('finds highest and lowest', () => {
    const r = highestLowest([
      { module: 'A', mark: 70 },
      { module: 'B', mark: 95 },
      { module: 'C', mark: 80 },
    ])
    expect(r.highest.module).toBe('B')
    expect(r.lowest.module).toBe('A')
  })
})

describe('sessionActualHours', () => {
  it('prefers actual start/end when available', () => {
    const s = {
      actual_start: '2026-01-01T10:00:00Z',
      actual_end: '2026-01-01T12:00:00Z',
      scheduled_start: '2026-01-01T09:00:00Z',
      scheduled_end: '2026-01-01T13:00:00Z',
    }
    expect(sessionActualHours(s)).toBeCloseTo(2, 2)
  })
  it('uses focus_seconds for focus sessions', () => {
    expect(sessionActualHours({ kind: 'focus', focus_seconds: 3600 })).toBeCloseTo(1, 2)
  })
  it('falls back to scheduled times when marked complete', () => {
    const s = {
      completed: true,
      scheduled_start: '2026-01-01T10:00:00Z',
      scheduled_end: '2026-01-01T11:30:00Z',
    }
    expect(sessionActualHours(s)).toBeCloseTo(1.5, 2)
  })
})

describe('sessionScheduledHours', () => {
  it('returns 0 for focus sessions', () => {
    expect(sessionScheduledHours({ kind: 'focus' })).toBe(0)
  })
  it('computes scheduled duration', () => {
    const s = {
      kind: 'study',
      scheduled_start: '2026-01-01T10:00:00Z',
      scheduled_end: '2026-01-01T12:00:00Z',
    }
    expect(sessionScheduledHours(s)).toBeCloseTo(2, 2)
  })
})

describe('studyConsistency', () => {
  it('counts distinct active days', () => {
    const now = new Date()
    const nowIso = now.toISOString()
    const yestIso = new Date(now.getTime() - 86400000).toISOString()
    const r = studyConsistency([
      { actual_start: nowIso, actual_end: new Date(now.getTime() + 3600000).toISOString() },
      { actual_start: yestIso, actual_end: new Date(now.getTime() - 86400000 + 3600000).toISOString() },
    ], 7)
    expect(r.activeDays).toBe(2)
    expect(r.totalDays).toBe(7)
  })
  it('returns 0 ratio for empty input', () => {
    expect(studyConsistency([], 7).activeDays).toBe(0)
  })
})