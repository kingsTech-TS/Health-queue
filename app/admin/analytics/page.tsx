"use client";

import { AuthenticatedLayout } from "@/components/layout/AppLayout";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/utils";
import { toast } from "sonner";
import { StatCard, CardSkeleton } from "@/components/ui/shared";
import {
  Users, CheckCircle2, Clock, AlertCircle, FlaskConical,
  Stethoscope, BarChart3, TrendingUp
} from "lucide-react";

export default function AdminAnalyticsPage() {
  const [timeframe, setTimeframe] = useState<"week" | "month">("month");
  const [stats, setStats] = useState({
    total_students: 0,
    registered_completed: 0,
    registered_pending: 0,
    students_attended: 0,
    students_missed: 0,
    lab_records: 0,
    physical_exams: 0,
  });
  const [byLevel, setByLevel] = useState<Record<string, number>>({});
  const [byFaculty, setByFaculty] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        setLoading(true);
        const res = await apiRequest<{
          total_students: number;
          completed_registrations: number;
          pending_registrations: number;
          students_attended: number;
          students_missed: number;
          lab_records_count: number;
          physical_exams_count: number;
          students_by_level: Record<string, number>;
          students_by_faculty: Record<string, number>;
        }>(`/api/admin/dashboard-stats?period=${timeframe}`);
        setStats({
          total_students: res.total_students,
          registered_completed: res.completed_registrations,
          registered_pending: res.pending_registrations,
          students_attended: res.students_attended,
          students_missed: res.students_missed,
          lab_records: res.lab_records_count,
          physical_exams: res.physical_exams_count,
        });
        setByLevel(res.students_by_level || {});
        setByFaculty(res.students_by_faculty || {});
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not load analytics.");
      } finally {
        setLoading(false);
      }
    };
    fetchStats();
  }, [timeframe]);

  return (
    <AuthenticatedLayout title="Registration Analytics">
      <div className="space-y-6">
        {/* Header with Week / Month Toggle (Prompt #42) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Health Registration Analytics</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Comprehensive metrics for university health screening throughput and departmental progress.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 self-start sm:self-auto">
            <button
              onClick={() => setTimeframe("week")}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                timeframe === "week"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              This Week
            </button>
            <button
              onClick={() => setTimeframe("month")}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                timeframe === "month"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              This Month
            </button>
          </div>
        </div>

        {/* 7 Required Metrics Cards (Prompt #42) */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            <StatCard
              label="Students Registered"
              value={stats.total_students}
              sub={`${timeframe === "week" ? "+14 this week" : "+52 this month"}`}
              icon={<Users size={18} />}
            />
            <StatCard
              label="Registrations Completed"
              value={stats.registered_completed}
              sub="Cleared for health cards"
              icon={<CheckCircle2 size={18} />}
            />
            <StatCard
              label="Registrations Pending"
              value={stats.registered_pending}
              sub="Awaiting completion"
              icon={<Clock size={18} />}
            />
            <StatCard
              label="Students Attended"
              value={stats.students_attended}
              sub="Processed at clinic"
              icon={<TrendingUp size={18} />}
            />
            <StatCard
              label="Students Missed"
              value={stats.students_missed}
              sub="Called but absent"
              icon={<AlertCircle size={18} />}
            />
            <StatCard
              label="Laboratory Records"
              value={stats.lab_records}
              sub="Specimens & antibiotic tests"
              icon={<FlaskConical size={18} />}
            />
            <StatCard
              label="Physical Examinations"
              value={stats.physical_exams}
              sub="Vitals & clinical checkups"
              icon={<Stethoscope size={18} />}
            />
            <StatCard
              label="Overall Clearance Rate"
              value={`${Math.round((stats.registered_completed / (stats.total_students || 1)) * 100)}%`}
              sub="Target: 95% target"
              icon={<BarChart3 size={18} />}
            />
          </div>
        )}

        {/* Visual Charts Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Level Distribution Chart */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              Registrations by Academic Level
            </h2>
            <div className="space-y-3">
              {Object.keys(byLevel).length === 0 && (
                <p className="text-xs text-slate-400">No students on the roster yet.</p>
              )}
              {Object.entries(byLevel)
                .sort(([a], [b]) => Number(a) - Number(b))
                .map(([lvl, count]) => ({
                  level: `${lvl} Level`,
                  count,
                  percent: Math.round((count / (stats.total_students || 1)) * 100),
                  color: "bg-emerald-500",
                }))
                .map((item) => (
                <div key={item.level} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold text-slate-700">
                    <span>{item.level}</span>
                    <span>{item.count} students ({item.percent}%)</span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${item.color}`} style={{ width: `${item.percent}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Departmental Progress Chart */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              Students by Faculty
            </h2>
            <div className="space-y-3">
              {Object.keys(byFaculty).length === 0 && (
                <p className="text-xs text-slate-400">No faculty data yet.</p>
              )}
              {Object.entries(byFaculty)
                .sort(([, a], [, b]) => b - a)
                .map(([faculty, count]) => {
                  const percent = Math.round((count / (stats.total_students || 1)) * 100);
                  return (
                    <div key={faculty} className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold text-slate-700">
                        <span>{faculty}</span>
                        <span>{count} students ({percent}%)</span>
                      </div>
                      <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full bg-emerald-600" style={{ width: `${percent}%` }} />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
    </AuthenticatedLayout>
  );
}
