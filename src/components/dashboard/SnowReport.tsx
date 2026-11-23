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
    <section aria-labelledby="snow-report-title" className="overflow-hidden rounded-3xl bg-slate-950 text-white shadow-xl shadow-slate-900/10">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 px-5 py-4 sm:px-7">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-300">Mountain conditions</p>
          <h2 id="snow-report-title" className="mt-1 text-xl font-bold tracking-tight">North Shore snow report</h2>
        </div>
        <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-slate-300">Forecast · Open-Meteo</span>
      </div>

      <div className="grid divide-y divide-white/10 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {mountains.map((mountain) => {
          const report = reports.find((item) => item.name === mountain.name)
          return (
            <article key={mountain.name} className="px-5 py-5 sm:px-7 sm:py-6">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-lg font-semibold">{mountain.name}</h3>
                <span className="text-2xl" aria-hidden="true">❄</span>
              </div>
              {loading ? (
                <p className="mt-5 text-sm text-slate-400">Loading mountain forecast…</p>
              ) : report ? (
                <>
                  <p className="mt-1 text-sm text-slate-300">{report.condition} <span className="mx-1 text-slate-500">·</span> {report.temperature === null ? '—' : `${Math.round(report.temperature)}°C`}</p>
                  <div className="mt-5 flex items-end gap-8">
                    <div>
                      <p className="text-3xl font-semibold tracking-tight">{report.snowfallNext24h === null ? '—' : `${report.snowfallNext24h.toFixed(1)} cm`}</p>
                      <p className="mt-1 text-xs text-slate-400">forecast snow · next 24h</p>
                    </div>
                    <div className="pb-0.5">
                      <p className="text-sm font-medium">{report.wind === null ? '—' : `${Math.round(report.wind)} km/h`}</p>
                      <p className="mt-1 text-xs text-slate-400">wind</p>
                    </div>
                  </div>
                </>
              ) : (
                <p className="mt-5 text-sm text-slate-400">Forecast temporarily unavailable</p>
              )}
              <a href={mountain.officialUrl} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-sky-300 transition hover:text-white">
                Official mountain report <span aria-hidden="true">↗</span>
              </a>
            </article>
          )
        })}
      </div>
      <p className="px-5 pb-4 text-xs text-slate-500 sm:px-7">Snowfall is forecast weather, not resort-measured accumulation or lift status.</p>
    </section>
  )
}
