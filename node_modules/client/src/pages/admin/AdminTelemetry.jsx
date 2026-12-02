import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { RefreshCw, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { adminFetch } from '../../context/adminApi';

function ServiceStatusLabel({ status }) {
  if (status === 'healthy') {
    return (
      <span className="inline-flex items-center gap-1.5 text-emerald-500 text-xs font-semibold">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Healthy</span>
      </span>
    );
  }
  if (status === 'degraded') {
    return (
      <span className="inline-flex items-center gap-1.5 text-red-500 text-xs font-semibold">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Degraded</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-amber-500 text-xs font-semibold">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      <span>{status === 'demo_mode' ? 'Demo Mode' : 'Not Configured'}</span>
    </span>
  );
}

export default function AdminTelemetry() {
  const { dark, t } = useOutletContext();
  const [range, setRange] = useState('30d');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { res, data: payload } = await adminFetch(`/api/admin/telemetry?range=${range}`);
      if (res.ok && payload?.ok) {
        setData(payload);
      } else if (res.status !== 401) {
        setError(payload?.message || 'Unable to load telemetry and health.');
      }
    } catch {
      setError('Network error while loading telemetry and health.');
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    loadTelemetry();
  }, [loadTelemetry]);

  const surfaceClass = dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200';
  const mutedText = dark ? 'text-[#B4BABB]' : 'text-slate-500';
  const services = data?.services;
  const channels = data?.channels;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className={`text-2xl font-extrabold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.admin.navTelemetry}
          </h1>
          <p className={`text-xs mt-1 ${mutedText}`}>
            Live infrastructure checks plus Voice AI transcription, command parsing, and WhatsApp webhook telemetry.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className={`inline-flex items-center p-1 rounded-xl border ${dark ? 'bg-[#101516] border-[#202829]' : 'bg-slate-100 border-slate-200'}`}>
            {['7d', '30d', '90d'].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold uppercase transition ${
                  range === r
                    ? dark
                      ? 'bg-[#08D9C0] text-black'
                      : 'bg-white text-slate-900 shadow-sm'
                    : dark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadTelemetry}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition ${
              dark ? 'bg-[#101516] border-[#202829] text-slate-200 hover:border-[#08D9C0]' : 'bg-white border-slate-200 text-slate-700 hover:border-[#087E73]'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.admin.refresh}</span>
          </button>
        </div>
      </div>

      {/* Live Service Probes */}
      {error && (
        <div role="alert" className="p-3.5 rounded-2xl border bg-red-500/10 border-red-500/40 text-red-500 text-xs sm:text-sm font-medium">
          {error}
        </div>
      )}

      {services?.database?.status === 'healthy' && services?.database?.migrationApplied === false && (
        <div className="p-3.5 rounded-2xl border bg-amber-500/10 border-amber-500/40 text-amber-500 text-xs font-medium">
          Super Admin SQL migration has not been applied to Supabase yet. Run <code className="font-mono">server/supabase/migrations/20261127_super_admin.sql</code> in Supabase SQL Editor for persistent audit logs, usage telemetry, and shop suspension columns.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`p-4 rounded-2xl border ${surfaceClass}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold">Backend API</span>
            <ServiceStatusLabel status={services?.backendApi?.status || 'healthy'} />
          </div>
          <p className={`text-xs mt-2 ${mutedText}`}>{services?.backendApi?.detail || 'Checking...'}</p>
        </div>

        <div className={`p-4 rounded-2xl border ${surfaceClass}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold">Supabase PostgreSQL</span>
            <ServiceStatusLabel status={services?.database?.status || 'unconfigured'} />
          </div>
          <p className={`text-xs mt-2 font-mono tabular-nums ${mutedText}`}>
            {services?.database?.latencyMs !== null && services?.database?.latencyMs !== undefined
              ? `${services.database.latencyMs}ms latency · `
              : ''}
            {services?.database?.detail || 'Checking...'}
          </p>
        </div>

        <div className={`p-4 rounded-2xl border ${surfaceClass}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold">Groq Whisper & Llama</span>
            <ServiceStatusLabel status={services?.groqAi?.status || 'unconfigured'} />
          </div>
          <p className={`text-xs mt-2 ${mutedText}`}>{services?.groqAi?.detail || 'Checking...'}</p>
        </div>

        <div className={`p-4 rounded-2xl border ${surfaceClass}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold">WhatsApp Cloud API</span>
            <ServiceStatusLabel status={services?.whatsapp?.status || 'demo_mode'} />
          </div>
          <p className={`text-xs mt-2 ${mutedText}`}>{services?.whatsapp?.detail || 'Checking...'}</p>
        </div>
      </div>

      {/* Channel Performance & Usage Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`rounded-2xl border p-5 space-y-4 ${surfaceClass}`}>
          <h2 className={`text-base font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
            Channel Reliability
          </h2>

          <div className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
            {[
              { label: 'Voice Transcription (Whisper)', stats: channels?.voiceTranscribe },
              { label: 'Voice Intent Execution', stats: channels?.voiceCommand },
              { label: 'WhatsApp Webhook', stats: channels?.whatsapp },
              { label: 'Backend API Errors', stats: channels?.apiErrors },
            ].map((row) => (
              <div key={row.label} className="py-3.5 space-y-1">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-semibold">{row.label}</span>
                  <span className="font-mono tabular-nums font-bold">
                    {row.stats?.total ?? 0} calls
                  </span>
                </div>
                <p className={`text-xs font-mono tabular-nums ${mutedText}`}>
                  {row.stats?.successRatePct ?? 100}% success · {row.stats?.fallback ?? 0} fallback · {row.stats?.error ?? 0} errors · avg {row.stats?.avgLatencyMs ?? 0}ms
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className={`lg:col-span-2 rounded-2xl border p-5 ${surfaceClass}`}>
          <h2 className={`text-base font-bold mb-1 ${dark ? 'text-white' : 'text-slate-900'}`}>
            Daily AI & Messaging Volume
          </h2>
          <p className={`text-xs mb-4 ${mutedText}`}>
            Voice requests, WhatsApp messages, and errors per day
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.series ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#202829' : '#E2E8F0'} vertical={false} />
                <XAxis dataKey="date" tickFormatter={(v) => String(v).slice(5)} stroke={dark ? '#747E80' : '#64748B'} fontSize={11} tickLine={false} />
                <YAxis stroke={dark ? '#747E80' : '#64748B'} fontSize={11} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: dark ? '#101516' : '#FFFFFF',
                    borderColor: dark ? '#202829' : '#E2E8F0',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: dark ? '#FFFFFF' : '#0F172A',
                  }}
                />
                <Bar dataKey="voice" name="Voice AI" fill="#08D9C0" radius={[4, 4, 0, 0]} />
                <Bar dataKey="whatsapp" name="WhatsApp" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                <Bar dataKey="errors" name="Errors" fill="#EF4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Telemetry Events */}
      <div className={`rounded-2xl border p-5 ${surfaceClass}`}>
        <h2 className={`text-base font-bold mb-1 ${dark ? 'text-white' : 'text-slate-900'}`}>
          Recent Usage & Error Events
        </h2>
        <p className={`text-xs mb-4 ${mutedText}`}>Latest real-time events logged by Voice and WhatsApp routes</p>

        {(data?.recentEvents ?? []).length === 0 ? (
          <p className={`py-8 text-center text-xs sm:text-sm ${mutedText}`}>{t.admin.noEventsYet}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className={`border-b text-[11px] uppercase tracking-wider ${dark ? 'border-[#202829] text-[#B4BABB]' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2 pr-4 font-semibold">Timestamp</th>
                  <th className="py-2 px-4 font-semibold">Channel</th>
                  <th className="py-2 px-4 font-semibold">Outcome</th>
                  <th className="py-2 px-4 font-semibold text-right">Latency</th>
                  <th className="py-2 pl-4 font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#202829]' : 'divide-slate-100'}`}>
                {data.recentEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className={`py-2.5 pr-4 font-mono tabular-nums text-xs ${mutedText}`}>
                      {ev.created_at.replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs">{ev.channel}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`text-xs font-semibold capitalize ${
                          ev.status === 'success'
                            ? 'text-emerald-500'
                            : ev.status === 'fallback'
                            ? 'text-amber-500'
                            : 'text-red-500'
                        }`}
                      >
                        {ev.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{ev.latency_ms} ms</td>
                    <td className={`py-2.5 pl-4 text-xs ${mutedText}`}>{ev.detail || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
