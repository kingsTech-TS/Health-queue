"use client";

import { useEffect, useState } from "react";
import { AuthenticatedLayout } from "@/components/layout/AppLayout";
import { apiRequest, formatDate } from "@/lib/utils";
import { ErrorState, TableSkeleton, PageHeader, StatusBadge } from "@/components/ui/shared";

export default function StudentPinkFilePage() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(false);
    try {
      const profile = await apiRequest<Record<string, unknown>>("/api/students/profile");
      setData(profile);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // /api/students/profile returns one flat object. Lab and physical exam
  // contents are deliberately not exposed to students by the backend.
  const basicInfo = data?.basic_info_submitted ? data : null;
  const caseNotes = data?.case_notes_submitted ? data : null;

  return (
    <AuthenticatedLayout title="Pink File">
      <PageHeader title="Pink File" subtitle="Your complete health center medical record" />

      {loading ? (
        <TableSkeleton rows={8} />
      ) : error ? (
        <ErrorState onRetry={load} />
      ) : (
        <div className="max-w-3xl space-y-6">
          {/* Header card */}
          <div className="bg-white rounded-xl border border-l-4 border-l-pink-400 border-slate-200 p-6">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-pink-500 text-lg">🩺</span>
              <h2 className="text-base font-semibold text-slate-900">PINK FILE</h2>
            </div>
            <p className="text-sm text-slate-500">Health Center Medical Record — EKSU Health Services</p>
            {Boolean(caseNotes?.hc_number) && (
              <div className="mt-3">
                <StatusBadge variant="success">HC: {String(caseNotes?.hc_number)}</StatusBadge>
              </div>
            )}
          </div>

          {/* Personal Info */}
          {basicInfo && (
            <Section title="Personal Information">
              <Grid items={[
                { label: "Surname", value: basicInfo.surname },
                { label: "First Name", value: basicInfo.first_name },
                { label: "Last Name", value: basicInfo.last_name },
                { label: "Age", value: basicInfo.age },
                { label: "Date of Birth", value: formatDate(String(basicInfo.date_of_birth ?? "")) },
                { label: "Sex", value: basicInfo.sex },
                { label: "Marital Status", value: basicInfo.marital_status },
                { label: "Nationality", value: basicInfo.nationality },
                { label: "State of Origin", value: basicInfo.state_of_origin },
                { label: "Religion", value: basicInfo.religion },
                { label: "Phone", value: basicInfo.phone_number },
                { label: "Home Address", value: basicInfo.home_address },
              ]} />
            </Section>
          )}

          {/* Case Notes */}
          {caseNotes && (
            <Section title="Case Notes">
              <Grid items={[
                { label: "HC Number", value: caseNotes.hc_number },
                { label: "Blood Group", value: caseNotes.blood_group },
                { label: "Genotype", value: caseNotes.genotype },
              ]} />
            </Section>
          )}

        </div>
      )}
    </AuthenticatedLayout>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-6">
      <h3 className="text-sm font-semibold text-slate-900 mb-4 pb-2 border-b border-slate-100">{title}</h3>
      {children}
    </div>
  );
}

function Grid({ items }: { items: { label: string; value: unknown }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="text-xs text-slate-400">{item.label}</dt>
          <dd className="text-slate-800 font-medium mt-0.5">{String(item.value ?? "—")}</dd>
        </div>
      ))}
    </dl>
  );
}
