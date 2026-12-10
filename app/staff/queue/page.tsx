"use client";

import { useAuth } from "@/contexts/AuthContext";
import { AuthenticatedLayout } from "@/components/layout/AppLayout";
import { useEffect, useState } from "react";
import { apiRequest, formatDateTime, parseServerDate } from "@/lib/utils";
import {
  StatusBadge,
  TableSkeleton,
  Modal,
  Button,
  FormField,
  Input,
  EmptyState,
} from "@/components/ui/shared";
import {
  CheckCircle2,
  XCircle,
  PhoneCall,
  Settings2,
  UserCheck,
  Eye,
  RefreshCw,
  Users,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import {
  MissRiskBadge,
  ServiceTimeInsight,
  SessionPlanAdvice,
  SessionSummaryPanel,
} from "@/components/queue/StaffQueueInsights";

interface QueueEntry {
  id: string;
  student_id: string;
  queue_number: number;
  name?: string;
  reg_number?: string;
  hc_number?: string | null;
  level?: number | null;
  status: "waiting" | "called" | "completed" | "missed";
  lab_unique_number?: string | null;
  priority?: boolean;
  missed_count?: number;
  estimated_call_time_local?: string | null;
  estimated_wait_minutes?: number | null;
  miss_risk?: "low" | "medium" | "high" | null;
  miss_risk_reasons?: string[];
}

const studentRecordHref = (entry: QueueEntry) =>
  `/staff/students/${entry.reg_number || entry.student_id}`;

interface ActiveSession {
  id: string;
  queue_type: string;
  title?: string;
  status: "draft" | "scheduled" | "active" | "completed" | "cancelled";
  max_students?: number;
  start_datetime?: string;
  end_datetime?: string;
  time_per_student_minutes?: number;
  current_count?: number;
}

// Server datetimes are naive UTC; convert to epoch ms for comparisons.
const serverTime = (value?: string) => parseServerDate(value)?.getTime() ?? 0;

// yyyy-mm-dd and HH:MM in the browser's local time, for the config form.
const localDateInput = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const localTimeInput = (date: Date) => date.toTimeString().slice(0, 5);

type QueueHistoryItem = ActiveSession & { created_at?: string };

export default function StaffQueuePage() {
  const { user } = useAuth();
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [entries, setEntries] = useState<QueueEntry[]>([]);
  const [history, setHistory] = useState<QueueHistoryItem[]>([]);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [historyEntries, setHistoryEntries] = useState<QueueEntry[]>([]);
  const [historyEntriesLoading, setHistoryEntriesLoading] = useState(false);
  const [endedSessionIds, setEndedSessionIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);

  // Form states for queue configuration
  const [configForm, setConfigForm] = useState({
    max_students: 50,
    title: "",
    date: localDateInput(new Date()),
    start_time: "08:00",
    end_time: "16:00",
    minutes_per_student: 10,
  });

  const isLabAttendant = user?.sub_role === "lab_attendant";
  const queueType = isLabAttendant ? "lab_test" : "physical_registration";
  const pageTitle = isLabAttendant ? "Laboratory Queue" : "Registration Queue";

  const fetchQueueData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [active, allSessions, pastSessions] = await Promise.all([
        apiRequest<ActiveSession>(`/api/queues/sessions/active/${queueType}`),
        apiRequest<ActiveSession[]>(
          `/api/queues/sessions?queue_type=${queueType}`,
        ),
        apiRequest<QueueHistoryItem[]>(
          `/api/queues/sessions/history?queue_type=${queueType}`,
        ),
      ]);
      const now = Date.now();
      const endedSessions = (allSessions || []).filter((item) =>
        item.status === "completed" ||
        item.status === "cancelled" ||
        Boolean(item.end_datetime && serverTime(item.end_datetime) <= now),
      );
      const currentSessions = (allSessions || []).filter((item) => !endedSessions.some((ended) => ended.id === item.id));
      const historyIds = new Set((pastSessions || []).map((item) => item.id));
      const mergedHistory = [
        ...(pastSessions || []),
        ...endedSessions.filter((item) => !historyIds.has(item.id)),
      ].sort((left, right) => serverTime(right.end_datetime || right.start_datetime) - serverTime(left.end_datetime || left.start_datetime));

      setSession(active && currentSessions.some((item) => item.id === active.id) ? active : null);
      setSessions(currentSessions);
      setHistory(mergedHistory);
      setEndedSessionIds(endedSessions.map((item) => item.id));

      if (active && active.id && currentSessions.some((item) => item.id === active.id)) {
        const queueEntries = await apiRequest<QueueEntry[]>(
          `/api/queues/sessions/${active.id}/entries`,
        );
        setEntries(queueEntries || []);
      } else {
        setEntries([]);
      }
    } catch {
      setSession(null);
      setSessions([]);
      setEndedSessionIds([]);
      setEntries([]);
      setHistory([]);
    } finally {
      setLoading(false);
    }
  };

  const selectSession = async (selected: ActiveSession) => {
    setSession(selected);
    if (!selected.id) return;
    try {
      const queueEntries = await apiRequest<QueueEntry[]>(
        `/api/queues/sessions/${selected.id}/entries`,
      );
      setEntries(queueEntries || []);
    } catch {
      setEntries([]);
    }
  };

  const openCreateModal = () => {
    setEditingSessionId(null);
    setConfigForm({
      max_students: 50,
      title: "",
      date: localDateInput(new Date()),
      start_time: "08:00",
      end_time: "16:00",
      minutes_per_student: 10,
    });
    setConfigModalOpen(true);
  };

  const openEditModal = (item: ActiveSession) => {
    setEditingSessionId(item.id);
    const start = parseServerDate(item.start_datetime) ?? new Date();
    const end = parseServerDate(item.end_datetime) ?? new Date();
    setConfigForm({
      max_students: item.max_students ?? 50,
      title: item.title || pageTitle,
      date: localDateInput(start),
      start_time: localTimeInput(start),
      end_time: localTimeInput(end),
      minutes_per_student: item.time_per_student_minutes ?? 10,
    });
    setConfigModalOpen(true);
  };

  useEffect(() => {
    queueMicrotask(() => {
      void fetchQueueData();
    });
    // Pick up students joining without a manual refresh.
    const timer = setInterval(() => {
      void fetchQueueData(true);
    }, 20000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueType]);

  const handleCreateOrUpdateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setActionLoading("config");
      const payload = {
        title: configForm.title || pageTitle,
        queue_type: queueType,
        max_students: Number(configForm.max_students),
        time_per_student_minutes: Number(configForm.minutes_per_student),
        start_datetime: new Date(
          `${configForm.date}T${configForm.start_time}:00`,
        ).toISOString(),
        end_datetime: new Date(
          `${configForm.date}T${configForm.end_time}:00`,
        ).toISOString(),
      };

      const res = await apiRequest<ActiveSession>(
        editingSessionId
          ? `/api/queues/sessions/${editingSessionId}`
          : "/api/queues/sessions",
        {
          method: editingSessionId ? "PUT" : "POST",
          body: JSON.stringify(payload),
        },
      );

      toast.success(
        editingSessionId
          ? "Queue session updated successfully!"
          : "Queue session created successfully!",
      );
      setConfigModalOpen(false);
      setSession(res);
      await fetchQueueData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to configure queue session",
      );
    } finally {
      setActionLoading(null);
    }
  };

  const deleteSession = async (sessionId: string) => {
    if (!window.confirm("Delete this queue session?")) return;
    try {
      setActionLoading(`delete-${sessionId}`);
      await apiRequest(`/api/queues/sessions/${sessionId}`, {
        method: "DELETE",
      });
      toast.success("Queue session deleted.");
      await fetchQueueData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete queue session",
      );
    } finally {
      setActionLoading(null);
    }
  };

  const isEnded = (item: ActiveSession) =>
    item.status === "completed" ||
    item.status === "cancelled" ||
    endedSessionIds.includes(item.id);

  const selectHistorySession = async (item: QueueHistoryItem) => {
    setSelectedHistoryId(item.id);
    setHistoryEntriesLoading(true);
    try {
      const result = await apiRequest<QueueEntry[]>(
        `/api/queues/sessions/${item.id}/entries`,
      );
      setHistoryEntries(result || []);
    } catch (err: unknown) {
      setHistoryEntries([]);
      toast.error(err instanceof Error ? err.message : "Failed to load queue students");
    } finally {
      setHistoryEntriesLoading(false);
    }
  };

  const handleCallNext = async () => {
    if (!session?.id) {
      toast.error("Please configure and start an active queue session first.");
      return;
    }
    try {
      setActionLoading("call-next");
      const called = await apiRequest<QueueEntry>(
        `/api/queues/sessions/${session.id}/call-next`,
        {
          method: "POST",
        },
      );
      toast.success(`Now calling Queue #${called?.queue_number || "Next"}!`);
      fetchQueueData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to call next student",
      );
    } finally {
      setActionLoading(null);
    }
  };

  const handleCompleteEntry = async (entryId: string) => {
    if (!session?.id) return;
    try {
      setActionLoading(entryId);
      await apiRequest(
        `/api/queues/sessions/${session.id}/entries/${entryId}/complete`,
        {
          method: "POST",
        },
      );
      toast.success("Student marked as completed!");
      fetchQueueData();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to complete entry",
      );
    } finally {
      setActionLoading(null);
    }
  };

  const handleMarkMissed = async (entryId: string) => {
    if (!session?.id) return;
    try {
      setActionLoading(entryId);
      await apiRequest(
        `/api/queues/sessions/${session.id}/entries/${entryId}/mark-missed`,
        {
          method: "POST",
        },
      );
      toast.info("Student marked as missed.");
      fetchQueueData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to mark missed");
    } finally {
      setActionLoading(null);
    }
  };

  const currentServing = entries.find((e) => e.status === "called");
  const waitingCount = entries.filter(
    (entry) => entry.status === "waiting",
  ).length;
  const completedCount = entries.filter(
    (entry) => entry.status === "completed",
  ).length;
  const missedCount = entries.filter(
    (entry) => entry.status === "missed",
  ).length;
  // Students still to be seen (waiting or currently called).
  const inQueueCount = waitingCount + (currentServing ? 1 : 0);
  // Backend capacity counts waiting, called and missed entries.
  const spotsTaken = inQueueCount + missedCount;
  const capacity = session?.max_students ?? 0;

  return (
    <AuthenticatedLayout title={pageTitle}>
      <div className="space-y-6">
        {/* Top Header & Actions (Prompt #24) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200">
          <div>
            <h1 className="text-xl font-bold text-slate-900">{pageTitle}</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {session
                ? "Queue session created and ready for students"
                : "No queue session configured"}
            </p>
            {session && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-sm font-semibold text-emerald-800">
                <Users size={15} />
                {inQueueCount} student{inQueueCount === 1 ? "" : "s"} in queue
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={openCreateModal}>
              <Settings2 size={14} className="mr-1.5" />
              Configure Queue
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={handleCallNext}
              loading={actionLoading === "call-next"}
              disabled={!session || session.status !== "active"}
            >
              <PhoneCall size={14} className="mr-1.5" />
              Call Next
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => void fetchQueueData()}
              title="Refresh Queue"
            >
              <RefreshCw size={14} />
            </Button>
          </div>
        </div>

        {session && (
          <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1.5">
                  <StatusBadge
                    variant={
                      session.status === "active" ? "success" : "warning"
                    }
                  >
                    {session.status === "active" ? "Active" : session.status}
                  </StatusBadge>
                  <span className="text-xs text-slate-400">
                    Queue session created
                  </span>
                </div>
                <h2 className="text-base font-bold text-slate-900">
                  {session.title || pageTitle}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {formatDateTime(session.start_datetime)} -{" "}
                  {formatDateTime(session.end_datetime)}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-center sm:min-w-56">
                <div className="rounded-lg bg-slate-50 px-4 py-2">
                  <p className="text-lg font-bold text-slate-900">
                    {session.max_students ?? "-"}
                  </p>
                  <p className="text-[11px] text-slate-500">Capacity</p>
                </div>
                <div className="rounded-lg bg-slate-50 px-4 py-2">
                  <p className="text-lg font-bold text-slate-900">
                    {session.time_per_student_minutes ?? "-"}
                  </p>
                  <p className="text-[11px] text-slate-500">Minutes/student</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {session && (
          <ServiceTimeInsight
            queueType={queueType}
            sessionId={session.id}
            configured={session.time_per_student_minutes}
            canApply={!isEnded(session)}
            onApplied={() => void fetchQueueData(true)}
          />
        )}

        {sessions.length > 1 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Queue Sessions
                </h2>
                <p className="text-xs text-slate-500">
                  Multiple sessions can use the same date at different start
                  times.
                </p>
              </div>
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                {sessions.length} Sessions
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {sessions.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-lg border p-3 ${item.id === session?.id ? "border-emerald-400 bg-emerald-50" : "border-slate-200"}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      void selectSession(item);
                    }}
                    className="w-full text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-800">
                        {item.title || pageTitle}
                      </span>
                      <StatusBadge
                        variant={item.status === "active" ? "success" : "muted"}
                      >
                        {item.status}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDateTime(item.start_datetime)} -{" "}
                      {formatDateTime(item.end_datetime)}
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                      <Users size={12} />
                      {item.current_count ?? 0}
                      {item.max_students ? ` / ${item.max_students}` : ""} in queue
                    </p>
                  </button>
                  {!isEnded(item) && <div className="mt-2 flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => openEditModal(item)}>Edit</Button>
                    <Button variant="ghost" size="sm" className="text-red-600" onClick={() => deleteSession(item.id)} loading={actionLoading === `delete-${item.id}`}>Delete</Button>
                  </div>}
                </div>
              ))}
            </div>
          </div>
        )}

        {session && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <QueueMetric label="In queue" value={inQueueCount} highlight />
              <QueueMetric label="Waiting" value={waitingCount} />
              <QueueMetric
                label="Now serving"
                value={currentServing ? `#${currentServing.queue_number}` : "—"}
              />
              <QueueMetric label="Completed" value={completedCount} />
              <QueueMetric label="Missed" value={missedCount} />
            </div>
            {capacity > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600">Capacity used</span>
                  <span className="font-semibold text-slate-800">
                    {spotsTaken} / {capacity} spots
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all ${spotsTaken >= capacity ? "bg-red-500" : spotsTaken / capacity >= 0.8 ? "bg-amber-500" : "bg-emerald-500"}`}
                    style={{ width: `${Math.min(100, (spotsTaken / capacity) * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* NOW SERVING CARD (Prompt #25) */}
        {currentServing && (
          <div className="p-6 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white shadow-lg">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="flex items-center gap-5">
                <div className="h-20 w-20 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex flex-col items-center justify-center shrink-0">
                  <span className="text-[10px] uppercase font-bold tracking-widest text-emerald-200">
                    NOW SERVING
                  </span>
                  <span className="text-3xl font-black">
                    #{String(currentServing.queue_number).padStart(3, "0")}
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="bg-white/20 text-white text-[11px] font-semibold px-2 py-0.5 rounded-full border border-white/20 uppercase tracking-wide">
                      Active Consultation
                    </span>
                    <span className="text-xs text-emerald-100">
                      {currentServing.level ? `${currentServing.level} Level` : "Undergraduate"}
                    </span>
                  </div>
                  <h2 className="text-2xl font-bold mt-1">
                    {currentServing.name || "Assigned Student"}
                  </h2>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    {currentServing.hc_number
                      ? `HC Number: ${currentServing.hc_number}`
                      : ""}{" "}
                    {currentServing.reg_number
                      ? `• ${currentServing.reg_number}`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href={studentRecordHref(currentServing)}
                >
                  <Button
                    variant="secondary"
                    size="md"
                    className="bg-white text-emerald-800 font-bold border-none hover:bg-emerald-50"
                  >
                    <Eye size={15} className="mr-1.5" />
                    Open Student Record
                  </Button>
                </Link>

                <Button
                  variant="outline"
                  size="md"
                  className="bg-emerald-700/80 text-white border-white/20 hover:bg-emerald-700"
                  onClick={() => handleCompleteEntry(currentServing.id)}
                  loading={actionLoading === currentServing.id}
                >
                  <CheckCircle2 size={15} className="mr-1.5" />
                  Mark Completed
                </Button>

                <Button
                  variant="ghost"
                  size="md"
                  className="text-red-100 hover:bg-red-500/20"
                  onClick={() => handleMarkMissed(currentServing.id)}
                  loading={actionLoading === currentServing.id}
                >
                  <XCircle size={15} className="mr-1.5" />
                  Mark Missed
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Queue Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Queue Roster
              </h2>
              <p className="text-xs text-slate-500">
                Missed students move to the back and are called again.
                Expected times use learned service times.
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg">
              {inQueueCount} in queue · {entries.length} total
            </span>
          </div>

          {loading ? (
            <div className="p-6">
              <TableSkeleton rows={6} />
            </div>
          ) : entries.length === 0 ? (
            <EmptyState
              icon={<UserCheck size={36} />}
              title="No students in queue"
              description="Configure and start a queue session, or wait for students to join for medical evaluation."
              action={
                <Button variant="primary" size="sm" onClick={openCreateModal}>
                  Configure Queue Now
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-xs font-semibold uppercase text-slate-500 tracking-wider">
                    <th className="py-3 px-4">Queue #</th>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">HC Number</th>
                    <th className="py-3 px-4">Level</th>
                    {isLabAttendant && (
                      <th className="py-3 px-4">Lab Number</th>
                    )}
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Expected</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map((entry) => (
                    <tr
                      key={entry.id}
                      className={
                        entry.status === "called"
                          ? "bg-emerald-50/50"
                          : "hover:bg-slate-50/80 transition"
                      }
                    >
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                        #{String(entry.queue_number).padStart(3, "0")}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-800">
                          {entry.name || "Student"}
                        </p>
                        <p className="text-xs text-slate-400 font-mono">
                          {entry.reg_number || "—"}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs font-medium text-slate-700">
                        {entry.hc_number || (
                          <span
                            className="font-sans font-normal italic text-slate-400"
                            title="HC numbers are issued when the student submits Case Notes, the last registration step."
                          >
                            Not issued yet
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {entry.level ? `${entry.level}L` : "—"}
                      </td>
                      {isLabAttendant && (
                        <td className="py-3.5 px-4 font-mono text-xs">
                          {entry.lab_unique_number || "—"}
                        </td>
                      )}
                      <td className="py-3.5 px-4">
                        <StatusBadge
                          variant={
                            entry.status === "completed"
                              ? "success"
                              : entry.status === "called"
                                ? "warning"
                                : entry.status === "missed"
                                  ? "danger"
                                  : "pending"
                          }
                        >
                          {entry.status}
                        </StatusBadge>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {entry.priority && (
                            <span className="rounded-full border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                              Priority
                            </span>
                          )}
                          {(entry.missed_count ?? 0) > 0 && (
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              Missed x{entry.missed_count}
                            </span>
                          )}
                          <MissRiskBadge
                            risk={entry.miss_risk}
                            reasons={entry.miss_risk_reasons}
                          />
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500">
                        {entry.estimated_call_time_local ? (
                          <>
                            <span className="font-semibold text-slate-700">
                              ~{entry.estimated_call_time_local}
                            </span>
                            {entry.estimated_wait_minutes != null && (
                              <span className="block text-[10px] text-slate-400">
                                in {entry.estimated_wait_minutes} min
                              </span>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link href={studentRecordHref(entry)}>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2.5 text-xs"
                            >
                              Open
                            </Button>
                          </Link>

                          {entry.status === "called" && (
                            <>
                              <Button
                                variant="primary"
                                size="sm"
                                className="h-8 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700"
                                onClick={() => handleCompleteEntry(entry.id)}
                                loading={actionLoading === entry.id}
                              >
                                Done
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2 text-xs text-red-600 hover:bg-red-50"
                                onClick={() => handleMarkMissed(entry.id)}
                                loading={actionLoading === entry.id}
                              >
                                Missed
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 p-4 sm:p-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Queue History
              </h2>
              <p className="text-xs text-slate-500">
                Completed and cancelled sessions for this queue type
              </p>
            </div>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
              {history.length} Sessions
            </span>
          </div>
          {history.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-400">
              No completed queue sessions yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <button type="button" onClick={() => { void selectHistorySession(item); }} className={`flex-1 text-left ${selectedHistoryId === item.id ? "rounded-lg bg-slate-50 p-2" : ""}`}>
                    <p className="text-sm font-semibold text-slate-800">
                      {item.title || pageTitle}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDateTime(item.start_datetime)} -{" "}
                      {formatDateTime(item.end_datetime)}
                    </p>
                    <p className="mt-1 text-xs font-medium text-emerald-700">View summary and students</p>
                  </button>
                  <div className="flex items-center gap-3">
                    <StatusBadge
                      variant={item.status === "cancelled" ? "danger" : "muted"}
                    >
                      {item.status}
                    </StatusBadge>
                    <span className="text-xs text-slate-400">
                      Capacity {item.max_students ?? "—"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
          {selectedHistoryId && (
            <div className="border-t border-slate-200 bg-slate-50 p-4 sm:p-5">
              <div className="mb-3"><SessionSummaryPanel key={selectedHistoryId} sessionId={selectedHistoryId} /></div>
              <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-bold text-slate-900">Students in selected queue</h3></div>
              {historyEntriesLoading ? <TableSkeleton rows={3} /> : historyEntries.length === 0 ? <p className="text-sm text-slate-500">No preserved students found for this session.</p> : <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white"><table className="w-full text-left text-sm"><thead className="bg-slate-100 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Queue #</th><th className="px-3 py-2">Student</th><th className="px-3 py-2">Lab number</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{historyEntries.map((entry) => <tr key={entry.id}><td className="px-3 py-2 font-mono">#{String(entry.queue_number ?? 0).padStart(3, "0")}</td><td className="px-3 py-2"><p className="font-semibold">{entry.name || "Student"}</p><p className="text-xs text-slate-400">{entry.reg_number || "—"}</p></td><td className="px-3 py-2 font-mono text-xs">{entry.lab_unique_number || "—"}</td><td className="px-3 py-2"><StatusBadge variant={entry.status === "completed" ? "success" : "warning"}>{entry.status}</StatusBadge></td><td className="px-3 py-2 text-right">{isLabAttendant && <Link href={studentRecordHref(entry)}><Button variant="outline" size="sm">Open Lab Record</Button></Link>}</td></tr>)}</tbody></table></div>}
            </div>
          )}
        </div>

        {/* Configuration Modal (Prompt #24) */}
        <Modal
          open={configModalOpen}
          onClose={() => setConfigModalOpen(false)}
          title={`${editingSessionId ? "Update" : "Configure"} ${pageTitle}`}
        >
          <form onSubmit={handleCreateOrUpdateSession} className="space-y-4">
            <FormField label="Session Title" required>
              <Input
                value={configForm.title}
                onChange={(e) =>
                  setConfigForm({ ...configForm, title: e.target.value })
                }
                placeholder={pageTitle}
                required
              />
            </FormField>
            <FormField label="Queue Date" required>
              <Input
                type="date"
                value={configForm.date}
                onChange={(e) =>
                  setConfigForm({ ...configForm, date: e.target.value })
                }
                required
              />
            </FormField>

            <FormField label="Starting Time" required>
              <Input
                type="time"
                value={configForm.start_time}
                onChange={(e) =>
                  setConfigForm({ ...configForm, start_time: e.target.value })
                }
                required
              />
            </FormField>

            <FormField label="Ending Time" required>
              <Input
                type="time"
                value={configForm.end_time}
                onChange={(e) =>
                  setConfigForm({ ...configForm, end_time: e.target.value })
                }
                required
              />
            </FormField>

            <FormField label="Maximum Number of Students" required>
              <Input
                type="number"
                min="1"
                max="500"
                value={configForm.max_students}
                onChange={(e) =>
                  setConfigForm({
                    ...configForm,
                    max_students: Number(e.target.value),
                  })
                }
                required
              />
            </FormField>

            <FormField label="Estimated Minutes per Student" required>
              <Input
                type="number"
                min="1"
                max="60"
                value={configForm.minutes_per_student}
                onChange={(e) =>
                  setConfigForm({
                    ...configForm,
                    minutes_per_student: Number(e.target.value),
                  })
                }
                required
              />
            </FormField>

            <SessionPlanAdvice
              queueType={queueType}
              date={configForm.date}
              startTime={configForm.start_time}
              endTime={configForm.end_time}
              minutesPerStudent={configForm.minutes_per_student}
              onUseMaxStudents={(value) =>
                setConfigForm((f) => ({ ...f, max_students: value }))
              }
              onUseEndTime={(value) =>
                setConfigForm((f) => ({ ...f, end_time: value }))
              }
            />

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfigModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={actionLoading === "config"}
              >
                Save Queue Session
              </Button>
            </div>
          </form>
        </Modal>
      </div>
    </AuthenticatedLayout>
  );
}

function QueueMetric({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string | number;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-4 ${highlight ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-white"}`}
    >
      <p
        className={`text-xs font-medium uppercase tracking-wide ${highlight ? "text-emerald-700" : "text-slate-400"}`}
      >
        {label}
      </p>
      <p
        className={`mt-1 text-xl font-bold ${highlight ? "text-emerald-800" : "text-slate-900"}`}
      >
        {value}
      </p>
    </div>
  );
}
