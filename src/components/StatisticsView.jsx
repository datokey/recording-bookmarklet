import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { CASE_ORIGINS } from '../data/options.js';

function BarChart({ series, originLabel }) {
  if (!series || !series.length) return null;
  const max = Math.max(1, ...series.map((d) => d.count));
  const width = 760;
  const height = 220;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const step = plotW / series.length;
  const barW = Math.max(8, Math.min(44, step * 0.62));
  const showEvery = series.length > 10 ? 5 : 1;
  const gridSteps = Math.min(max, 4);

  return (
    <svg
      className="stats-svg"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Grafik tiket recorded harian${originLabel ? ` — ${originLabel}` : ''} (Asia/Jakarta)`}
    >
      {Array.from({ length: gridSteps + 1 }, (_, g) => {
        const val = Math.round((max / gridSteps) * g);
        const y = padTop + plotH - (val / max) * plotH;
        return (
          <g key={g}>
            <line x1={padLeft} y1={y} x2={width - padRight} y2={y} className="chart-grid" />
            <text x={padLeft - 8} y={y + 4} textAnchor="end" className="chart-axis">
              {val}
            </text>
          </g>
        );
      })}
      {series.map((pt, idx) => {
        const bh = pt.count > 0 ? Math.max(3, (pt.count / max) * plotH) : 1;
        const x = padLeft + idx * step + (step - barW) / 2;
        const y = padTop + plotH - bh;
        const showLabel = idx % showEvery === 0 || idx === series.length - 1;
        const showVal = pt.count > 0 && series.length <= 10;
        return (
          <g key={pt.date} className="chart-bar-group">
            <rect
              x={x.toFixed(1)}
              y={y.toFixed(1)}
              width={barW.toFixed(1)}
              height={bh.toFixed(1)}
              rx="4"
              className={`chart-bar${pt.count === 0 ? ' is-zero' : ''}`}
            >
              <title>{`${pt.date} (${pt.label}): ${pt.count} tiket recorded${originLabel ? ` — ${originLabel}` : ''}`}</title>
            </rect>
            {showVal && (
              <text x={x + barW / 2} y={y - 5} textAnchor="middle" className="chart-value">
                {pt.count}
              </text>
            )}
            {showLabel && (
              <text x={x + barW / 2} y={height - 14} textAnchor="middle" className="chart-axis">
                {pt.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export default function StatisticsView({
  configured,
  authenticated,
  stats,
  loading,
  error,
  onRefresh,
  onGoSettings,
}) {
  const [range, setRange] = useState('7');
  const [origin, setOrigin] = useState('all');

  const activeStats =
    stats && origin !== 'all' && stats.byOrigin?.[origin]
      ? stats.byOrigin[origin]
      : stats;
  const originLabel = origin === 'all' ? '' : origin;

  return (
    <section className="shell ws-view" aria-labelledby="stats-heading">
      <div className="ws-head">
        <div>
          <h1 className="ws-title" id="stats-heading">Statistics</h1>
          <p className="ws-desc">
            {stats
              ? `Zona waktu: ${stats.timezone} (berdasarkan recorded_at)`
              : 'Zona waktu: Asia/Jakarta (berdasarkan recorded_at)'}
          </p>
        </div>
        <div className="ws-head-actions">
          <button className="btn btn-secondary btn-sm" type="button" onClick={onRefresh}>
            <RefreshCw size={14} strokeWidth={2} aria-hidden="true" />
            Muat ulang
          </button>
        </div>
      </div>

      {!configured || !authenticated ? (
        <div className="ws-empty">
          <p className="ws-empty-title">
            {!configured ? 'Supabase belum dikonfigurasi' : 'Belum masuk (Sign In)'}
          </p>
          <p className="ws-empty-desc">
            Statistik belum tersedia sampai API backend diimplementasikan.
          </p>
          <button className="btn btn-primary btn-sm" type="button" onClick={onGoSettings}>
            Buka Settings
          </button>
        </div>
      ) : loading ? (
        <div className="ws-empty">
          <p className="ws-empty-desc">Menghitung statistik dari database…</p>
        </div>
      ) : error ? (
        <div className="ws-empty ws-empty--error">
          <p className="ws-empty-title">Gagal memuat statistik</p>
          <p className="ws-empty-desc">{error}</p>
        </div>
      ) : stats ? (
        <>
          <div className="stats-origin-bar">
            <span className="stats-filter-label">Case Origin</span>
            <div className="range-toggle" role="group" aria-label="Filter case origin">
              <button
                className={`theme-btn${origin === 'all' ? ' is-active' : ''}`}
                type="button"
                aria-pressed={origin === 'all'}
                onClick={() => setOrigin('all')}
              >
                Semua
              </button>
              {CASE_ORIGINS.map((name) => (
                <button
                  key={name}
                  className={`theme-btn${origin === name ? ' is-active' : ''}`}
                  type="button"
                  aria-pressed={origin === name}
                  onClick={() => setOrigin(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div className="origin-grid">
            {CASE_ORIGINS.map((name, idx) => {
              const data = stats.byOrigin?.[name];
              if (!data) return null;
              const active = origin === name;
              return (
                <button
                  key={name}
                  type="button"
                  className={`card origin-card${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => setOrigin(active ? 'all' : name)}
                >
                  <span className="origin-card-head">
                    <span className="origin-name">
                      <span
                        className={`origin-dot origin-dot--${idx === 0 ? 'care' : 'merchant'}`}
                        aria-hidden="true"
                      />
                      {name}
                    </span>
                    <span className="origin-total">
                      <strong>{data.recordedTotal}</strong> recorded
                    </span>
                  </span>
                  <span className="origin-metrics">
                    <span className="origin-metric">
                      <span className="origin-metric-label">Hari Ini</span>
                      <span className="origin-metric-value">{data.today}</span>
                    </span>
                    <span className="origin-metric">
                      <span className="origin-metric-label">Minggu Ini</span>
                      <span className="origin-metric-value">{data.thisWeek}</span>
                    </span>
                    <span className="origin-metric">
                      <span className="origin-metric-label">Bulan Ini</span>
                      <span className="origin-metric-value">{data.thisMonth}</span>
                    </span>
                    <span className="origin-metric">
                      <span className="origin-metric-label">Pending</span>
                      <span className="origin-metric-value origin-metric-value--pending">
                        {data.pendingTotal}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="stats-grid">
            <div className="card stat-card">
              <span className="stat-label">Recorded Hari Ini</span>
              <span className="stat-value">{activeStats.today}</span>
            </div>
            <div className="card stat-card">
              <span className="stat-label">Recorded Kemarin</span>
              <span className="stat-value">{activeStats.yesterday}</span>
            </div>
            <div className="card stat-card">
              <span className="stat-label">Minggu Ini</span>
              <span className="stat-value">{activeStats.thisWeek}</span>
            </div>
            <div className="card stat-card">
              <span className="stat-label">Bulan Ini</span>
              <span className="stat-value">{activeStats.thisMonth}</span>
            </div>
            <div className="card stat-card">
              <span className="stat-label">Total Pending</span>
              <span className="stat-value stat-value--pending">{activeStats.pendingTotal}</span>
            </div>
            <div className="card stat-card">
              <span className="stat-label">Total Recorded</span>
              <span className="stat-value stat-value--recorded">{activeStats.recordedTotal}</span>
            </div>
          </div>

          <div className="card chart-card">
            <div className="chart-head">
              <div>
                <h2 className="card-title">
                  Aktivitas Recorded Harian{originLabel ? ` — ${originLabel}` : ''}
                </h2>
                <p className="card-desc">
                  Dihitung dari tanggal case ditandai <strong>RECORDED</strong> (<code>recorded_at</code>), bukan <code>created_at</code>.
                </p>
              </div>
              <div className="range-toggle" role="group" aria-label="Range tanggal grafik">
                <button
                  className={`theme-btn${range === '7' ? ' is-active' : ''}`}
                  type="button"
                  aria-pressed={range === '7'}
                  onClick={() => setRange('7')}
                >
                  7 hari
                </button>
                <button
                  className={`theme-btn${range === '30' ? ' is-active' : ''}`}
                  type="button"
                  aria-pressed={range === '30'}
                  onClick={() => setRange('30')}
                >
                  30 hari
                </button>
              </div>
            </div>
            <BarChart
              series={range === '30' ? activeStats.last30Days : activeStats.last7Days}
              originLabel={originLabel}
            />
          </div>
        </>
      ) : null}
    </section>
  );
}
