"use client";

import { useState } from "react";
import { ExternalLink, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

const isPdf = (url: string) => /\.pdf(?:$|[?#])/i.test(url);

// Cloudinary can render the first page of an uploaded PDF as a JPEG. That
// displays even when the account blocks direct PDF delivery.
function pdfFirstPageImage(url: string): string | null {
  if (!url.includes("res.cloudinary.com") || !url.includes("/image/upload/")) return null;
  return url
    .replace("/image/upload/", "/image/upload/pg_1/")
    .replace(/\.pdf(?=$|[?#])/i, ".jpg");
}

type View = "image" | "pdf-image" | "pdf-frame" | "failed";

export function ReceiptPreview({ url, className }: { url: string; className?: string }) {
  const pdf = isPdf(url);
  const pdfImage = pdf ? pdfFirstPageImage(url) : null;
  const [view, setView] = useState<View>(pdf ? (pdfImage ? "pdf-image" : "pdf-frame") : "image");

  const openLink = (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
    >
      Open original {pdf ? "PDF" : "file"} <ExternalLink size={12} />
    </a>
  );

  if (view === "failed") {
    return (
      <div className={cn("flex h-56 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center", className)}>
        <FileText size={30} className="text-slate-400" />
        <p className="text-sm font-medium text-slate-700">Preview unavailable</p>
        <p className="text-xs text-slate-500">The receipt couldn&apos;t be shown here. Open it to review.</p>
        {openLink}
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", className)}>
      {view === "pdf-frame" ? (
        <iframe
          src={url}
          title="Payment receipt"
          className="h-[60vh] min-h-80 w-full rounded-lg border border-slate-200 bg-white"
        />
      ) : (
        <a href={url} target="_blank" rel="noopener noreferrer" className="block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={view === "pdf-image" && pdfImage ? pdfImage : url}
            alt="Payment receipt"
            onError={() => setView(view === "pdf-image" ? "pdf-frame" : "failed")}
            className="max-h-[60vh] w-full rounded-lg border border-slate-200 bg-white object-contain"
          />
        </a>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-400">
          {view === "pdf-image" ? "Page 1 of the PDF shown" : pdf ? "PDF receipt" : "Click the image to view full size"}
        </span>
        {openLink}
      </div>
    </div>
  );
}
