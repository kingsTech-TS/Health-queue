"use client";

import { AuthenticatedLayout } from "@/components/layout/AppLayout";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/utils";
import {
  StatusBadge, TableSkeleton, EmptyState, Input, Select,
  Button, Modal, FormField
} from "@/components/ui/shared";
import {
  Search, Upload, UserPlus, Eye, ReceiptText
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

import { BulkStudentUploadModal } from "@/components/admin/BulkStudentUploadModal";
import { ReceiptPreview } from "@/components/admin/ReceiptPreview";

interface Student {
  id: string;
  registration_number: string;
  surname?: string;
  first_name?: string;
  other_names?: string;
  email?: string;
  faculty?: string;
  department?: string;
  level?: string;
  hc_number?: string;
  registration_status?: string;
  registration_complete?: boolean;
  payment_receipt_url?: string;
  payment_confirmed?: boolean;
  payment_rejected?: boolean;
  payment_rejection_remark?: string | null;
  payment_ai_review?: { decision?: string; confidence?: number | null; reason?: string; status?: string } | null;
}

export default function AdminStudentsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("all");
  const [facultyFilter, setFacultyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Single Add Student Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addLoading, setAddLoading] = useState(false);
  // Adds a registration number to the roster; the student then signs up themselves.
  const [addForm, setAddForm] = useState({
    registration_number: "",
    level: "100",
  });

  // Bulk Upload Modal
  const [bulkModalOpen, setBulkModalOpen] = useState(false);

  const [paymentTarget, setPaymentTarget] = useState<Student | null>(null);
  const [confirmingPayment, setConfirmingPayment] = useState(false);
  const [rejectingPayment, setRejectingPayment] = useState(false);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectionRemark, setRejectionRemark] = useState("");

  const fetchStudents = async () => {
    try {
      setLoading(true);
      const res = await apiRequest<Student[]>("/api/admin/students");
      setStudents(res || []);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not load students.");
      setStudents([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    queueMicrotask(() => { void fetchStudents(); });
  }, []);

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setAddLoading(true);
      // `level` is a query parameter; the body is the list of registration numbers.
      const res = await apiRequest<{ added_count: number; skipped_count: number }>(
        `/api/admin/add-students-by-level?level=${addForm.level}`,
        {
          method: "POST",
          body: JSON.stringify([addForm.registration_number.trim()]),
        }
      );
      if (res.added_count === 0) {
        toast.error("That registration number is invalid or already on the roster.");
        return;
      }
      toast.success("Student added to the roster. They can now sign up with this registration number.");
      setAddModalOpen(false);
      setAddForm({ registration_number: "", level: "100" });
      fetchStudents();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to add student");
    } finally {
      setAddLoading(false);
    }
  };


  const handleConfirmPayment = async () => {
    if (!paymentTarget) return;
    try {
      setConfirmingPayment(true);
      await apiRequest(`/api/admin/confirm-payment/${paymentTarget.id}`, { method: "POST" });
      toast.success("Student payment confirmed.");
      setPaymentTarget(null);
      await fetchStudents();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to confirm payment");
    } finally {
      setConfirmingPayment(false);
    }
  };

  const handleRejectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget || !rejectionRemark.trim()) return;
    try {
      setRejectingPayment(true);
      await apiRequest(`/api/admin/reject-payment/${paymentTarget.id}`, {
        method: "POST",
        body: JSON.stringify({ remark: rejectionRemark.trim() }),
      });
      toast.success("Payment receipt rejected.");
      setPaymentTarget(null);
      setShowRejectForm(false);
      setRejectionRemark("");
      await fetchStudents();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to reject payment");
    } finally {
      setRejectingPayment(false);
    }
  };

  const paymentStatus = (student: Student) => {
    if (student.payment_confirmed) return { label: "Confirmed", variant: "success" as const };
    if (student.payment_rejected) return { label: "Rejected", variant: "danger" as const };
    if (student.payment_receipt_url) return { label: "Pending review", variant: "warning" as const };
    return { label: "Not uploaded", variant: "muted" as const };
  };

  const filtered = students.filter((s) => {
    const fullName = `${s.surname || ""} ${s.first_name || ""}`.toLowerCase();
    const query = search.toLowerCase();
    const matchesSearch =
      !search ||
      fullName.includes(query) ||
      (s.registration_number && s.registration_number.toLowerCase().includes(query)) ||
      (s.hc_number && s.hc_number.toLowerCase().includes(query));

    const matchesLevel = levelFilter === "all" || String(s.level) === levelFilter;
    const matchesFaculty = facultyFilter === "all" || s.faculty === facultyFilter;
    const registrationStatus = s.registration_complete ? "completed" : s.registration_status || "in_progress";
    const matchesStatus = statusFilter === "all" || registrationStatus === statusFilter;

    return matchesSearch && matchesLevel && matchesFaculty && matchesStatus;
  });

  return (
    <AuthenticatedLayout title="Student Management">
      <div className="space-y-6">
        {/* Header (Prompt #37) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Student Management</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Administer student matric rosters, upload batch cohorts, and manage registration records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBulkModalOpen(true)}
            >
              <Upload size={14} className="mr-1.5" />
              Upload Students
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => setAddModalOpen(true)}
            >
              <UserPlus size={14} className="mr-1.5" />
              Add Student
            </Button>
          </div>
        </div>

        {/* Filter bar */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
            <Input
              placeholder="Search name, matric, HC #..."
              className="pl-9 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <Select className="text-xs" value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)}>
            <option value="all">All Levels</option>
            <option value="100">100 Level</option>
            <option value="200">200 Level</option>
            <option value="300">300 Level</option>
            <option value="400">400 Level</option>
            <option value="500">500 Level</option>
          </Select>

          <Select className="text-xs" value={facultyFilter} onChange={(e) => setFacultyFilter(e.target.value)}>
            <option value="all">All Faculties</option>
            <option value="Science">Science</option>
            <option value="Engineering">Engineering</option>
            <option value="Arts">Arts</option>
            <option value="Law">Law</option>
            <option value="Social Sciences">Social Sciences</option>
          </Select>

          <Select className="text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Registration Statuses</option>
            <option value="completed">Completed</option>
            <option value="in_progress">In Progress</option>
            <option value="pending">Pending</option>
          </Select>
        </div>

        {/* Students Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-6">
              <TableSkeleton rows={6} />
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8">
              <EmptyState
                icon={<Search size={36} />}
                title="No students found"
                description="There are no student records matching your current filters."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearch("");
                      setLevelFilter("all");
                      setFacultyFilter("all");
                      setStatusFilter("all");
                    }}
                  >
                    Clear Filters
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-xs font-semibold uppercase text-slate-500 tracking-wider">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Identifier / Matric</th>
                    <th className="py-3 px-4">Level</th>
                    <th className="py-3 px-4">Faculty & Department</th>
                    <th className="py-3 px-4">Registration Status</th>
                    <th className="py-3 px-4">Payment</th>
                    <th className="py-3 px-4">HC Number</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((s) => {
                    const name = `${s.surname || ""} ${s.first_name || ""}`.trim() || s.email?.split("@")[0] || "Student";
                    return (
                      <tr key={s.id} className="hover:bg-slate-50 transition">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-slate-900">{name}</p>
                          <p className="text-xs text-slate-400">{s.email || "No email"}</p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-700">
                          {s.registration_number}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium">{s.level || "100"}L</td>
                        <td className="py-3.5 px-4 text-xs">
                          <p className="text-slate-800">{s.department || "General"}</p>
                          <p className="text-[11px] text-slate-400">{s.faculty || "Science"}</p>
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge
                            variant={
                              s.registration_complete || s.registration_status === "completed"
                                ? "success"
                                : s.registration_status === "in_progress"
                                ? "warning"
                                : "pending"
                            }
                          >
                            {s.registration_complete ? "Completed" : s.registration_status || "In Progress"}
                          </StatusBadge>
                        </td>
                        <td className="py-3.5 px-4">
                          {(() => {
                            const status = paymentStatus(s);
                            const aiDec = s.payment_ai_review?.decision;
                            return (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <StatusBadge variant={status.variant}>{status.label}</StatusBadge>
                                  {aiDec === "likely_valid" && (
                                    <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                                      AI: Valid
                                    </span>
                                  )}
                                  {aiDec === "likely_invalid" && (
                                    <span className="text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 px-1.5 py-0.5 rounded-full">
                                      AI: Suspicious
                                    </span>
                                  )}
                                  {aiDec === "needs_manual_review" && (
                                    <span className="text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded-full">
                                      AI: Review
                                    </span>
                                  )}
                                </div>
                                {s.payment_receipt_url && (
                                  <div className="flex items-center gap-2 mt-1">
                                    <button
                                      type="button"
                                      onClick={() => setPaymentTarget(s)}
                                      className="text-[11px] text-blue-600 hover:underline"
                                    >
                                      View receipt
                                    </button>
                                    {!s.payment_confirmed && !s.payment_rejected && (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-7 px-2 text-[11px]"
                                        onClick={() => setPaymentTarget(s)}
                                      >
                                        <ReceiptText size={12} className="mr-1" /> Review
                                      </Button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-emerald-700">
                          {s.hc_number || "—"}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Link href={`/staff/students/${s.registration_number || s.id}`}>
                              <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs">
                                <Eye size={13} className="mr-1" />
                                View
                              </Button>
                            </Link>

                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Add Student Modal */}
        <Modal open={addModalOpen} onClose={() => setAddModalOpen(false)} title="Add New Student">
          <form onSubmit={handleAddStudent} className="space-y-4">
            <FormField label="Registration / Matric Number" required>
              <Input
                placeholder="e.g. EKSU/2026/0491"
                value={addForm.registration_number}
                onChange={(e) => setAddForm({ ...addForm, registration_number: e.target.value })}
                required
              />
            </FormField>

            <FormField label="Academic Level" required>
              <Select
                value={addForm.level}
                onChange={(e) => setAddForm({ ...addForm, level: e.target.value })}
              >
                <option value="100">100 Level</option>
                <option value="200">200 Level</option>
                <option value="300">300 Level</option>
                <option value="400">400 Level</option>
                <option value="500">500 Level</option>
                <option value="600">600 Level</option>
              </Select>
            </FormField>

            <p className="text-xs text-slate-500">
              The student will create their own account and fill in their faculty and department during registration.
            </p>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <Button type="button" variant="outline" onClick={() => setAddModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={addLoading}>
                Add Student
              </Button>
            </div>
          </form>
        </Modal>

        {/* Bulk Student Upload Wizard Modal (Prompt #38) */}
        <BulkStudentUploadModal
          open={bulkModalOpen}
          onClose={() => setBulkModalOpen(false)}
          onSuccess={fetchStudents}
        />

        <Modal
          open={!!paymentTarget}
          onClose={() => {
            if (confirmingPayment || rejectingPayment) return;
            setPaymentTarget(null);
            setShowRejectForm(false);
            setRejectionRemark("");
          }}
          title="Review Payment Receipt"
          size="lg"
        >
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              <p className="font-semibold text-slate-900">{paymentTarget?.surname} {paymentTarget?.first_name}</p>
              <p className="text-xs mt-1">{paymentTarget?.registration_number}</p>
            </div>
            {paymentTarget?.payment_receipt_url ? (
              <ReceiptPreview url={paymentTarget.payment_receipt_url} />
            ) : (
              <p className="rounded-lg bg-slate-50 p-4 text-center text-sm text-slate-500">
                This student hasn&apos;t uploaded a receipt yet.
              </p>
            )}
            {paymentTarget?.payment_receipt_url && !paymentTarget.payment_confirmed && !paymentTarget.payment_rejected && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button className="flex-1" onClick={handleConfirmPayment} loading={confirmingPayment} disabled={rejectingPayment}>
                  Confirm Payment
                </Button>
                <Button variant="danger" className="flex-1" onClick={() => setShowRejectForm(true)} disabled={confirmingPayment || showRejectForm}>
                  Reject
                </Button>
              </div>
            )}
            {showRejectForm && (
              <form onSubmit={handleRejectPayment} className="space-y-3 border-t border-slate-100 pt-4">
                <FormField label="Rejection reason" required>
                  <textarea
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    rows={3}
                    value={rejectionRemark}
                    onChange={(e) => setRejectionRemark(e.target.value)}
                    placeholder="Explain what the student should correct"
                    required
                  />
                </FormField>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setShowRejectForm(false)} disabled={rejectingPayment}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="danger" loading={rejectingPayment}>
                    Reject Receipt
                  </Button>
                </div>
              </form>
            )}
          </div>
        </Modal>
      </div>
    </AuthenticatedLayout>
  );
}
