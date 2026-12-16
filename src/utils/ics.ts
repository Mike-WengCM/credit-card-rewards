import { Campaign } from '../types';
import { getTaipeiToday } from './date';

function toGCalUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function makeTaipeiDate(
  year: number,
  month: number,
  day: number,
  hour = 9,
  minute = 0
): Date {
  return new Date(Date.UTC(year, month - 1, day, hour - 8, minute, 0));
}

function getTaipeiComponents(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

function parseIsoDate(raw: string | undefined | null): [number, number, number] | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const parts = raw.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return [parts[0], parts[1], parts[2]];
}

function extractHourMinute(text: string): [number, number] | null {
  const m = text.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return [hh, mm];
}

export interface ResolvedCampaignWindow {
  start: Date;
  end: Date;
  rrule: string | null;
}

/**
 * Resolve the next upcoming registration/reminder window and optional RRULE
 * for a campaign based on openAt, recurrenceRule, and spendPeriod.
 */
export function resolveCampaignWindow(
  campaign: Campaign,
  now: Date = new Date()
): ResolvedCampaignWindow {
  const rule = campaign.registration.recurrenceRule ?? '';
  const openAtRaw = campaign.registration.openAt ?? '';
  const openAtDate = openAtRaw ? new Date(openAtRaw) : new Date(NaN);
  const hasValidOpenAt = !Number.isNaN(openAtDate.getTime());

  const startParts = parseIsoDate(campaign.spendPeriod.start);
  const endParts = parseIsoDate(campaign.spendPeriod.end);
  const spendEndDate = endParts
    ? makeTaipeiDate(endParts[0], endParts[1], endParts[2], 23, 59)
    : null;
  const untilSuffix =
    spendEndDate && spendEndDate.getTime() > now.getTime()
      ? `;UNTIL=${toGCalUtc(spendEndDate)}`
      : '';

  const nowTp = getTaipeiComponents(now);
  const ruleTime = extractHourMinute(rule);
  const openAtTp = hasValidOpenAt ? getTaipeiComponents(openAtDate) : null;
  const defaultHour =
    ruleTime?.[0] ??
    (openAtTp && (openAtTp.hour !== 0 || openAtTp.minute !== 0)
      ? openAtTp.hour
      : 9);
  const defaultMinute =
    ruleTime?.[1] ??
    (openAtTp && (openAtTp.hour !== 0 || openAtTp.minute !== 0)
      ? openAtTp.minute
      : 0);

  let start = new Date(NaN);
  let rrule: string | null = null;

  if (rule.includes('每月')) {
    const dayMatch = rule.match(/每月\s*(\d{1,2})\s*日/);
    const targetDay = dayMatch ? Math.min(31, Math.max(1, Number(dayMatch[1]))) : 1;

    let year = nowTp.year;
    let month = nowTp.month;
    const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
    let candidate = makeTaipeiDate(
      year,
      month,
      Math.min(targetDay, daysInMonth(year, month)),
      defaultHour,
      defaultMinute
    );

    if (candidate.getTime() < now.getTime()) {
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
      candidate = makeTaipeiDate(
        year,
        month,
        Math.min(targetDay, daysInMonth(year, month)),
        defaultHour,
        defaultMinute
      );
    }

    if (hasValidOpenAt && openAtDate.getTime() > candidate.getTime()) {
      candidate = openAtDate;
    }

    if (!spendEndDate || candidate.getTime() <= spendEndDate.getTime()) {
      start = candidate;
      rrule = `FREQ=MONTHLY;BYMONTHDAY=${targetDay}${untilSuffix}`;
    }
  } else if (rule.includes('每週')) {
    let candidate = makeTaipeiDate(
      nowTp.year,
      nowTp.month,
      nowTp.day,
      defaultHour,
      defaultMinute
    );
    if (candidate.getTime() < now.getTime()) {
      candidate = new Date(candidate.getTime() + 24 * 60 * 60 * 1000);
    }
    if (hasValidOpenAt && openAtDate.getTime() > candidate.getTime()) {
      candidate = openAtDate;
    }
    if (!spendEndDate || candidate.getTime() <= spendEndDate.getTime()) {
      start = candidate;
      rrule = `FREQ=WEEKLY${untilSuffix}`;
    }
  } else if (rule.includes('每季')) {
    if (hasValidOpenAt && openAtDate.getTime() >= now.getTime()) {
      start = openAtDate;
      rrule = `FREQ=MONTHLY;INTERVAL=3${untilSuffix}`;
    } else {
      const nextQMonth = Math.floor((nowTp.month - 1) / 3) * 3 + 4;
      const qYear = nextQMonth > 12 ? nowTp.year + 1 : nowTp.year;
      const qMonth = nextQMonth > 12 ? nextQMonth - 12 : nextQMonth;
      const nextQuarter = makeTaipeiDate(qYear, qMonth, 1, defaultHour, defaultMinute);
      if (!spendEndDate || nextQuarter.getTime() <= spendEndDate.getTime()) {
        start = nextQuarter;
        rrule = `FREQ=MONTHLY;INTERVAL=3${untilSuffix}`;
      }
    }
  }

  if (Number.isNaN(start.getTime())) {
    if (hasValidOpenAt) {
      start = openAtDate;
    } else if (startParts) {
      const periodStart = makeTaipeiDate(startParts[0], startParts[1], startParts[2], 9, 0);
      if (
        periodStart.getTime() < now.getTime() &&
        spendEndDate &&
        now.getTime() <= spendEndDate.getTime()
      ) {
        let upcoming = makeTaipeiDate(
          nowTp.year,
          nowTp.month,
          nowTp.day,
          defaultHour,
          defaultMinute
        );
        if (upcoming.getTime() < now.getTime()) {
          upcoming = new Date(upcoming.getTime() + 24 * 60 * 60 * 1000);
        }
        start =
          upcoming.getTime() <= spendEndDate.getTime()
            ? upcoming
            : periodStart;
      } else {
        start = periodStart;
      }
    } else {
      const todayFallback = new Date(`${getTaipeiToday(now)}T09:00:00+08:00`);
      start = Number.isNaN(todayFallback.getTime()) ? new Date(now.getTime()) : todayFallback;
    }
  }

  const end = new Date(start.getTime() + 30 * 60 * 1000);
  return { start, end, rrule };
}

/**
 * Format the next scheduled reminder timestamp in Asia/Taipei for display on CampaignCard.
 */
export function getNextReminderPreview(
  campaign: Campaign,
  now: Date = new Date()
): string | null {
  if (!campaign.registration.required) return null;
  const { start, rrule } = resolveCampaignWindow(campaign, now);
  if (Number.isNaN(start.getTime())) return null;
  const tp = getTaipeiComponents(start);
  const datePart = `${tp.year}-${String(tp.month).padStart(2, '0')}-${String(tp.day).padStart(2, '0')}`;
  const timePart = `${String(tp.hour).padStart(2, '0')}:${String(tp.minute).padStart(2, '0')}`;
  const repeatLabel = rrule
    ? rrule.includes('FREQ=WEEKLY')
      ? '（每週重複）'
      : rrule.includes('INTERVAL=3')
      ? '（每季重複）'
      : '（每月重複）'
    : '';
  return `${datePart} ${timePart}${repeatLabel}`;
}

function buildCampaignDetails(campaign: Campaign): string {
  return [
    campaign.registration.quota ? `名額：${campaign.registration.quota}` : '',
    campaign.registration.appPathHint ? `路徑：${campaign.registration.appPathHint}` : '',
    campaign.registration.url ? `網址：${campaign.registration.url}` : '',
    ...campaign.notes,
  ]
    .filter(Boolean)
    .join('\n');
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function buildGoogleCalendarUrl(
  campaign: Campaign,
  now: Date = new Date()
): string {
  const { start, end, rrule } = resolveCampaignWindow(campaign, now);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `【刷卡登錄】${campaign.title}`,
    dates: `${toGCalUtc(start)}/${toGCalUtc(end)}`,
    details: buildCampaignDetails(campaign),
  });
  if (rrule) {
    params.set('recur', `RRULE:${rrule}`);
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Generate RFC 5545 .ics calendar file contents with a 15-minute reminder.
 */
export function buildCampaignIcs(campaign: Campaign, now: Date = new Date()): string {
  const { start, end, rrule } = resolveCampaignWindow(campaign, now);
  const summary = escapeIcsText(`【刷卡登錄】${campaign.title}`);
  const description = escapeIcsText(buildCampaignDetails(campaign));
  const safeId = campaign.id.replace(/[^a-zA-Z0-9_-]/g, '_');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CreditCardRewards//PWA//ZH-TW',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${safeId}@credit-card-rewards`,
    `DTSTAMP:${toGCalUtc(now)}`,
    `DTSTART:${toGCalUtc(start)}`,
    `DTEND:${toGCalUtc(end)}`,
    ...(rrule ? [`RRULE:${rrule}`] : []),
    `SUMMARY:${summary}`,
    ...(description ? [`DESCRIPTION:${description}`] : []),
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${summary}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return lines.join('\r\n');
}

export function downloadCampaignIcs(campaign: Campaign): void {
  const icsContent = buildCampaignIcs(campaign);
  const blob = new Blob([icsContent], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${campaign.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}
