interface AthleteCardProps {
  id: string
  name: string
  imageUrl?: string
  hasReport?: boolean
  isDemo?: boolean
  stats: {
    label: string
    value: string
  }[]
  onClick: () => void
  onDelete?: () => void
}

export default function AthleteCard({ name, imageUrl, hasReport, isDemo, stats, onClick, onDelete }: AthleteCardProps) {
  return (
    <div 
      className="group overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.98]"
    >
      <div className="flex items-center p-3 sm:p-4">
        <div 
          onClick={onClick}
          className="flex-shrink-0 cursor-pointer"
        >
          {imageUrl ? (
            <img 
              src={imageUrl} 
              alt={name}
              className="h-12 w-12 sm:h-16 sm:w-16 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 sm:h-14 sm:w-14">
              <span className="text-xl font-semibold text-slate-500 sm:text-2xl">
                {name.charAt(0).toUpperCase()}
              </span>
            </div>
          )}
        </div>
        <div 
          onClick={onClick}
          className="ml-3 sm:ml-4 flex-1 min-w-0 cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg">{name}</h3>
            {isDemo && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">Practice</span>}
            {hasReport && (
              <svg className="w-5 h-5 text-green-600 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
            {stats.map((stat, index) => (
              <div key={index} className="text-xs sm:text-sm">
                <span className="text-gray-500">{stat.label}:</span>
                <span className="ml-1 font-medium text-gray-900">{stat.value}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="ml-2 flex items-center space-x-1">
          {onDelete && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onDelete()
              }}
              className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors opacity-0 group-hover:opacity-100 sm:opacity-100"
              title="Delete athlete"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          )}
          <div onClick={onClick} className="text-gray-400 cursor-pointer">
            <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </div>
      </div>
    </div>
  )
}
