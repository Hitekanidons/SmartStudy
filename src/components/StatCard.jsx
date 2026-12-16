const TONES = {
  default: 'text-gray-900',
  good: 'text-green-600',
  warn: 'text-amber-600',
  bad: 'text-red-600',
  brand: 'text-brand-600',
}

export default function StatCard({ label, value, sublabel, icon: Icon, tone = 'default' }) {
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
            {label}
          </p>
          <p className={`mt-1 text-2xl font-semibold ${TONES[tone] ?? TONES.default}`}>
            {value}
          </p>
          {sublabel && <p className="mt-1 text-xs text-gray-500">{sublabel}</p>}
        </div>
        {Icon && (
          <div className="rounded-lg bg-brand-50 p-2 text-brand-600">
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  )
}