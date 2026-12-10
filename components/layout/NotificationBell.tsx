"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, Clock } from "lucide-react";
import { toast } from "sonner";
import { apiRequest, cn, parseServerDate } from "@/lib/utils";

interface Notification {
  id: string;
  type?: string;
  message: string;
  read: boolean;
  created_at?: string;
}

interface NotificationsResponse {
  unread_count: number;
  notifications: Notification[];
}

const POLL_MS = 30000;

function timeAgo(value?: string) {
  const date = parseServerDate(value);
  if (!date) return "";
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  // Ids already seen, so only notifications that arrive while the page is open pop a toast.
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<NotificationsResponse>("/api/notifications?limit=20");
      const list = res.notifications || [];
      if (seen.current) {
        for (const n of list) {
          if (!n.read && !seen.current.has(n.id)) {
            toast(n.type === "queue_reminder" ? "Queue reminder" : "Notification", {
              description: n.message,
              duration: 10000,
            });
          }
        }
      }
      seen.current = new Set(list.map((n) => n.id));
      setItems(list);
      setUnread(res.unread_count || 0);
    } catch {
      // Notifications are non-essential; keep the last good state.
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const markRead = async (n: Notification) => {
    if (n.read) return;
    setItems((prev) => prev.map((i) => (i.id === n.id ? { ...i, read: true } : i)));
    setUnread((c) => Math.max(0, c - 1));
    try {
      await apiRequest(`/api/notifications/${n.id}/read`, { method: "POST" });
    } catch {
      void load();
    }
  };

  const markAllRead = async () => {
    setItems((prev) => prev.map((i) => ({ ...i, read: true })));
    setUnread(0);
    try {
      await apiRequest("/api/notifications/read-all", { method: "POST" });
    } catch {
      void load();
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-50 mt-1.5 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
              <p className="text-sm font-semibold text-slate-800">Notifications</p>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                >
                  <CheckCheck size={13} /> Mark all read
                </button>
              )}
            </div>
            <div className="max-h-96 overflow-y-auto">
              {items.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-slate-400">
                  You&apos;re all caught up.
                </p>
              ) : (
                items.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => void markRead(n)}
                    className={cn(
                      "flex w-full gap-3 border-b border-slate-50 px-4 py-3 text-left transition last:border-0 hover:bg-slate-50",
                      !n.read && "bg-emerald-50/50",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
                        n.read ? "bg-slate-100 text-slate-400" : "bg-emerald-100 text-emerald-700",
                      )}
                    >
                      {n.type === "queue_reminder" ? <Clock size={14} /> : <Bell size={14} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block text-xs leading-relaxed",
                          n.read ? "text-slate-600" : "font-medium text-slate-800",
                        )}
                      >
                        {n.message}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-slate-400">
                        {timeAgo(n.created_at)}
                      </span>
                    </span>
                    {!n.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />}
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
