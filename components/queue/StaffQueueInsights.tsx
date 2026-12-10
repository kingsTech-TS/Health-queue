"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, BarChart3, Lightbulb, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { apiRequest, cn, formatTime, parseServerDate } from "@/lib/utils";
import { Button } from "@/components/ui/shared";

interface ServiceTimeReport {
  sample_size: number;
  median_minutes: number | null;
  configured_minutes: number | null;
  suggested_minutes: number | null;
  no_show_rate: number;
  message?: string;
}

interface SessionPlan {
  capacity: number;
  eligible_not_seen: number;
  already_queued: number;
  to_plan_for: number;
  minutes_per_student: number;
  estimate_source: string;
  suggested_max_students: number;
  suggested_sessions: number;
  suggested_end_datetime: string | null;
  message: string;
}

interface SessionSummary {
  stats: {
    joined: number;
    seen: number;
    average_minutes: number | null;
    missed_at_least_once: number;
    never_seen: number;
    urgent: number;
    busiest_hour: string | null;
    busiest_hour_count: number;
  };
  text: string;
  text_source: "ai" | "template";
  ai_error?: string;
}

/** Learned minutes-per-student vs what staff set, with a one-click fix. */
export function ServiceTimeInsight({
  queueType,
  sessionId,
  configured,
  canApply,
  onApplied,
}: {
  queueType: string;
  sessionId?: string;
  configured?: number;
  canApply: boolean;
  onApplied: () => void;
}) {
  const [report, setReport] = useState<ServiceTimeReport | null>(null);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const query = sessionId ? `?session_id=${sessionId}` : "";
    apiRequest<ServiceTimeReport>(`/api/queues/insights/service-time/${queueType}${query}`)
      .then((r) => !cancelled && setReport(r))
      .catch(() => !cancelled && setReport(null));
    return () => {
      cancelled = true;
    };
    // Re-fetch when the configured value changes (e.g. after applying the suggestion).
  }, [queueType, sessionId, configured]);

  if (!report?.message) return null;

  const suggestion =
    report.suggested_minutes != null && report.suggested_minutes !== configured
      ? report.suggested_minutes
      : null;

  const apply = async () => {
    if (!sessionId) return;
    setApplying(true);
    try {
      await apiRequest(`/api/queues/sessions/${sessionId}/apply-suggested-time`, { method: "POST" });
      toast.success(`Minutes per student set to ${suggestion}. Student estimates are updated.`);
      onApplied();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not apply the suggested time");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-blue-200 bg-blue-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5">
        <BarChart3 size={18} className="mt-0.5 shrink-0 text-blue-600" />
        <div className="text-sm text-blue-950">
          <p className="font-semibold">Service time insight</p>
          <p className="text-xs leading-relaxed text-blue-900/80">{report.message}</p>
        </div>
      </div>
      {suggestion != null && canApply && sessionId && (
        <Button size="sm" variant="outline" onClick={apply} loading={applying} className="shrink-0">
          Use {suggestion} min
        </Button>
      )}
    </div>
  );
}

/** Advice shown in the configure modal: demand vs how many students fit. */
export function SessionPlanAdvice({
  queueType,
  date,
  startTime,
  endTime,
  minutesPerStudent,
  onUseMaxStudents,
  onUseEndTime,
}: {
  queueType: string;
  date: string;
  startTime: string;
  endTime: string;
  minutesPerStudent: number;
  onUseMaxStudents: (value: number) => void;
  onUseEndTime: (value: string) => void;
}) {
  const [plan, setPlan] = useState<SessionPlan | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const start = new Date(`${date}T${startTime}:00`);
    const end = new Date(`${date}T${endTime}:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return;
    let cancelled = false;
    // Debounce so typing a time doesn't fire a request per keystroke.
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        start_datetime: start.toISOString(),
        end_datetime: end.toISOString(),
        time_per_student_minutes: String(minutesPerStudent || 10),
      });
      apiRequest<SessionPlan>(`/api/queues/insights/plan/${queueType}?${params}`)
        .then((p) => {
          if (cancelled) return;
          setPlan(p);
          setError(null);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setPlan(null);
          setError(err instanceof Error ? err.message : null);
        });
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [queueType, date, startTime, endTime, minutesPerStudent]);

  if (error) {
    return <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</p>;
  }
  if (!plan) return null;

  const suggestedEnd = parseServerDate(plan.suggested_end_datetime);
  const sameDay = suggestedEnd && suggestedEnd.toDateString() === new Date(`${date}T00:00:00`).toDateString();

  return (
    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
      <div className="flex items-start gap-2">
        <Lightbulb size={16} className="mt-0.5 shrink-0 text-amber-600" />
        <div className="space-y-1 text-xs leading-relaxed">
          <p className="font-semibold">Planning suggestion</p>
          <p>{plan.message}</p>
          <p className="text-amber-900/70">
            {plan.eligible_not_seen} eligible not yet seen · {plan.already_queued} already in a queue ·
            about {plan.capacity} fit at {plan.minutes_per_student} min each
            {plan.estimate_source.startsWith("learned") ? " (learned)" : " (your setting)"}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 pl-6">
        {plan.suggested_max_students > 0 && (
          <Button type="button" size="sm" variant="outline" onClick={() => onUseMaxStudents(plan.suggested_max_students)}>
            Set max to {plan.suggested_max_students}
          </Button>
        )}
        {suggestedEnd && sameDay && (
          <Button type="button" size="sm" variant="outline" onClick={() => onUseEndTime(formatTime(suggestedEnd))}>
            Extend to {formatTime(suggestedEnd)}
          </Button>
        )}
      </div>
    </div>
  );
}

/** End-of-session numbers plus a short written summary. */
export function SessionSummaryPanel({ sessionId }: { sessionId: string }) {
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async (refresh = false) => {
    try {
      const s = await apiRequest<SessionSummary>(
        `/api/queues/sessions/${sessionId}/summary${refresh ? "?refresh=true" : ""}`,
      );
      setSummary(s);
    } catch {
      setSummary(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    apiRequest<SessionSummary>(`/api/queues/sessions/${sessionId}/summary`)
      .then((s) => !cancelled && setSummary(s))
      .catch(() => !cancelled && setSummary(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (loading) return <div className="h-24 animate-pulse rounded-xl bg-slate-100" />;
  if (!summary) return null;

  const { stats } = summary;
  const tiles = [
    { label: "Seen", value: `${stats.seen} / ${stats.joined}` },
    { label: "Avg time", value: stats.average_minutes != null ? `${stats.average_minutes} min` : "—" },
    { label: "Missed a turn", value: stats.missed_at_least_once },
    { label: "Not seen", value: stats.never_seen },
    { label: "Urgent", value: stats.urgent },
    { label: "Busiest", value: stats.busiest_hour ?? "—" },
  ];

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Sparkles size={16} className="mt-0.5 shrink-0 text-emerald-600" />
          <div>
            <p className="text-sm font-semibold text-slate-800">Session summary</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">{summary.text}</p>
            <p className="mt-1 text-[10px] text-slate-400">
              {summary.text_source === "ai" ? "Written by AI from the exact numbers below" : "Generated from session data"}
            </p>
            {summary.ai_error && (
              <p className="mt-1 flex items-center gap-1 text-[10px] text-amber-700">
                <AlertTriangle size={10} /> AI wording unavailable: {summary.ai_error}
              </p>
            )}
          </div>
        </div>
        <Button
          size="sm"
          variant="ghost"
          title="Regenerate summary"
          loading={refreshing}
          onClick={async () => {
            setRefreshing(true);
            await load(true);
            setRefreshing(false);
          }}
        >
          {!refreshing && <RefreshCw size={13} />}
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-lg bg-slate-50 px-2 py-2 text-center">
            <p className="text-sm font-bold text-slate-800">{t.value}</p>
            <p className="text-[10px] text-slate-500">{t.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MissRiskBadge({ risk, reasons }: { risk?: string | null; reasons?: string[] }) {
  if (!risk || risk === "low") return null;
  return (
    <span
      title={reasons?.length ? `Why: ${reasons.join("; ")}` : undefined}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
        risk === "high"
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-amber-200 bg-amber-50 text-amber-700",
      )}
    >
      <AlertTriangle size={10} />
      {risk === "high" ? "Likely to miss" : "May miss"}
    </span>
  );
}
