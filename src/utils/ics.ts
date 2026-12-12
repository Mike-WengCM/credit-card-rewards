import { Campaign } from '../types';
import { getTaipeiToday } from './date';

function toGCalUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function resolveCampaignWindow(campaign: Campaign): { start: Date; end: Date } {
  const candidates = [
    campaign.registration.openAt ?? '',
    `${campaign.spendPeriod.start}T09:00:00+08:00`,
    `${getTaipeiToday()}T09:00:00+08:00`,
  ];

  let start = new Date(NaN);
  for (const raw of candidates) {
    if (!raw) continue;
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      start = d;
      break;
    }
  }
  if (Number.isNaN(start.getTime())) {
    start = new Date();
  }

  const end = new Date(start.getTime() + 30 * 60 * 1000);
  return { start, end };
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

export function buildGoogleCalendarUrl(campaign: Campaign): string {
  const { start, end } = resolveCampaignWindow(campaign);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `【刷卡登錄】${campaign.title}`,
    dates: `${toGCalUtc(start)}/${toGCalUtc(end)}`,
    details: buildCampaignDetails(campaign),
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Generate RFC 5545 .ics calendar file contents with a 15-minute reminder.
 */
export function buildCampaignIcs(campaign: Campaign, now: Date = new Date()): string {
  const { start, end } = resolveCampaignWindow(campaign);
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
