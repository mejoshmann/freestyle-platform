import { useEffect, useState } from 'react'

interface MountainReport {
  name: string
  temperature: number | null
  wind: number | null
  snowfallNext24h: number | null
  condition: string
  officialUrl: string
}

const mountains = [
  { name: 'Grouse Mountain', latitude: 49.3726, longitude: -123.0995, officialUrl: 'https://www.grousemountain.com/current_conditions' },
  { name: 'Cypress Mountain', latitude: 49.3968, longitude: -123.2043, officialUrl: 'https://www.cypressmountain.com/mountain-report' },
]

function describeWeather(code: number | undefined): string {
  if (code === undefined) return 'Conditions unavailable'
  if (code === 0) return 'Clear'
  if (code <= 3) return 'Cloudy'
  if (code <= 48) return 'Low visibility'
  if (code <= 67 || (code >= 80 && code <= 82)) return 'Rain'
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) return 'Snow'
  if (code >= 95) return 'Thunderstorms'
  return 'Mixed conditions'
}

function snowfallForNext24Hours(times: string[], snowfall: number[], now: Date): number {
  return times.reduce((total, time, index) => {
    const hour = new Date(time)
    return hour >= now && hour.getTime() < now.getTime() + 24 * 60 * 60 * 1000
      ? total + (snowfall[index] || 0)
      : total
  }, 0)
}

async function loadMountain(mountain: typeof mountains[number]): Promise<MountainReport> {
  const params = new URLSearchParams({
    latitude: String(mountain.latitude),
    longitude: String(mountain.longitude),
    current: 'temperature_2m,weather_code,wind_speed_10m',
    hourly: 'snowfall',
    forecast_days: '2',
    timezone: 'America/Vancouver',
  })
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`)
  if (!response.ok) throw new Error('Snow report unavailable')
  const data = await response.json()
  const now = new Date()
  const snowfall = snowfallForNext24Hours(data.hourly?.time || [], data.hourly?.snowfall || [], now)

  return {
    name: mountain.name,
    temperature: data.current?.temperature_2m ?? null,
    wind: data.current?.wind_speed_10m ?? null,
    snowfallNext24h: Number.isFinite(snowfall) ? snowfall : null,
    condition: describeWeather(data.current?.weather_code),
    officialUrl: mountain.officialUrl,
  }
}

export default function SnowReport() {
  const [reports, setReports] = useState<MountainReport[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    Promise.all(mountains.map(loadMountain))
      .then((data) => { if (!cancelled) setReports(data) })
      .catch(() => { if (!cancelled) setReports([]) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  return (
    <section aria-labelledby="snow-report-title" className="overflow-hidden rounded-2xl bg-slate-950 text-white shadow-xl shadow-slate-900/10 sm:rounded-3xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:items-end sm:gap-3 sm:px-7 sm:py-4">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-sky-300 sm:text-xs sm:tracking-[0.2em]">Mountain conditions</p>
          <h2 id="snow-report-title" className="mt-0.5 text-lg font-bold tracking-tight sm:mt-1 sm:text-xl">North Shore snow report</h2>
        </div>
        <span className="rounded-full border border-white/15 bg-white/5 px-2 py-1 text-[9px] text-slate-300 sm:px-3 sm:text-xs">Forecast<span className="hidden sm:inline"> · Open-Meteo</span></span>
      </div>

      <div className="grid grid-cols-2 divide-x divide-white/10 sm:divide-y-0">
        {mountains.map((mountain) => {
          const report = reports.find((item) => item.name === mountain.name)
          return (
            <article key={mountain.name} className="min-w-0 px-3 py-3 sm:px-7 sm:py-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="truncate text-sm font-semibold sm:text-lg">{mountain.name.replace(' Mountain', '')}<span className="hidden sm:inline"> Mountain</span></h3>
                <span className="hidden text-2xl sm:inline" aria-hidden="true">❄</span>
              </div>
              {loading ? (
                <p className="mt-3 text-[11px] text-slate-400 sm:mt-5 sm:text-sm">Loading forecast…</p>
              ) : report ? (
                <>
                  <p className="mt-0.5 truncate text-[10px] text-slate-300 sm:mt-1 sm:text-sm">{report.condition} <span className="mx-0.5 text-slate-500 sm:mx-1">·</span> {report.temperature === null ? '—' : `${Math.round(report.temperature)}°C`}</p>
                  <div className="mt-3 grid grid-cols-[1fr_auto] items-end gap-2 sm:mt-5 sm:flex sm:gap-8">
                    <div>
                      <p className="text-2xl font-semibold tracking-tight sm:text-3xl">{report.snowfallNext24h === null ? '—' : `${report.snowfallNext24h.toFixed(1)} cm`}</p>
                      <p className="mt-0.5 text-[9px] text-slate-400 sm:mt-1 sm:text-xs"><span className="sm:hidden">next 24h</span><span className="hidden sm:inline">forecast snow · next 24h</span></p>
                    </div>
                    <div className="pb-0.5 text-right sm:text-left">
                      <p className="text-xs font-medium sm:text-sm">{report.wind === null ? '—' : `${Math.round(report.wind)} km/h`}</p>
                      <p className="mt-0.5 text-[9px] text-slate-400 sm:mt-1 sm:text-xs">wind</p>
                    </div>
                  </div>
                </>
              ) : (
                <p className="mt-3 text-[11px] text-slate-400 sm:mt-5 sm:text-sm">Forecast temporarily unavailable</p>
              )}
              <a href={mountain.officialUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-9 items-center gap-1 text-[10px] font-semibold text-sky-300 transition hover:text-white sm:mt-5 sm:min-h-0 sm:gap-1.5 sm:text-sm">
                Official report <span className="hidden sm:inline">mountain</span><span aria-hidden="true">↗</span>
              </a>
            </article>
          )
        })}
      </div>
      <p className="px-4 pb-3 text-[9px] leading-3 text-slate-500 sm:px-7 sm:pb-4 sm:text-xs sm:leading-normal">Forecast snowfall, not resort-measured accumulation or lift status.</p>
    </section>
  )
}
