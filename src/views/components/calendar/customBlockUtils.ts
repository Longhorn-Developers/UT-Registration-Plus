import type { Day } from '@shared/types/CourseMeeting';
import type { CustomBlockDraft } from '@shared/types/CustomBlock';

export function minuteAtPosition(offset: number, height: number, start: number, end: number): number {
    const minutes = start + (offset / height) * (end - start);
    return Math.min(end, Math.max(start, Math.round(minutes / 15) * 15));
}

export const BLOCK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const satisfies readonly Day[];

export const DEFAULT_BLOCK = {
    name: '',
    days: [],
    startTime: 480,
    endTime: 540,
    allDay: false,
    syncAcrossAllSchedules: true,
    conflictHighlight: true,
} satisfies CustomBlockDraft;

export function parseBlockTime(value: string): number | null {
    // 5:00am, 5:00a, 5am, or a bare 5 (read as 24-hour, so 5am)
    const match = value.trim().match(/^(\d{1,2})(?::([0-5]\d))?\s*(?:([ap])m?)?$/i);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2] ?? 0);
    const period = match[3]?.toLowerCase();
    if (period ? hours < 1 || hours > 12 : hours > 23) return null;
    const total = (period ? (hours % 12) + (period === 'p' ? 12 : 0) : hours) * 60 + minutes;
    // Not clamped to the visible grid so the form can report out-of-range times instead of silently correcting them
    return Math.min(1425, Math.round(total / 15) * 15);
}

// Pushes the end time an hour past the start when the start is moved to or after it, capped at max (and 11:45pm)
export function adjustEndTime(start: number, end: number, max = 1425): number {
    if (start < end) return end;
    return Math.max(start, Math.min(start + 60, max, 1425));
}

export function isBlockTimeInRange(minutes: number, start: number, end: number): boolean {
    return minutes >= start && minutes <= end;
}

export function formatBlockTime(minutes: number): string {
    const hour = Math.floor(minutes / 60);
    return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')}${hour < 12 ? 'am' : 'pm'}`;
}
