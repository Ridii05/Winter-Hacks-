import { formatMoney as coreFormatMoney, type Currency } from "@secret-santa/core";

export function money(amount: number, currency: Currency = "INR"): string {
  return coreFormatMoney(amount, currency);
}

export function timeAgo(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diff = Math.max(0, now - then);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(then).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function clockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function deadlineLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export interface TimeLeft {
  past: boolean;
  days: number;
  hours: number;
  minutes: number;
  label: string;
}

export function timeLeft(iso: string, now: number = Date.now()): TimeLeft {
  const target = new Date(iso).getTime();
  const diff = target - now;
  if (Number.isNaN(target)) return { past: false, days: 0, hours: 0, minutes: 0, label: "" };
  if (diff <= 0) {
    return { past: true, days: 0, hours: 0, minutes: 0, label: "Deadline passed" };
  }
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  let label: string;
  if (days >= 1) label = `${days}d ${hours}h left`;
  else if (hours >= 1) label = `${hours}h ${minutes}m left`;
  else label = `${Math.max(1, minutes)}m left`;
  return { past: false, days, hours, minutes, label };
}

export function splitTags(text: string, max = 8): string[] {
  return text
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, max);
}

export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Generates an ISO timestamp N days from now (used by the create-room form). */
export function daysFromNowIso(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}
