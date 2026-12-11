import { Campaign } from '../types';

function toIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

export function downloadCampaignIcs(campaign: Campaign): void {
  const start = campaign.registration.openAt
    ? new Date(campaign.registration.openAt)
    : new Date(`${campaign.spendPeriod.start}T09:00:00+08:00`);
  const end = new Date(start.getTime() + 30 * 60 * 1000);

  const descriptionParts = [
    campaign.registration.quota ? `名額：${campaign.registration.quota}` : '',
    campaign.registration.appPathHint ? `路徑：${campaign.registration.appPathHint}` : '',
    campaign.registration.url ? `網址：${campaign.registration.url}` : '',
    ...campaign.notes,
  ].filter(Boolean);

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Credit Card Rewards PWA//ZH',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${campaign.id}@credit-card-rewards`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(start)}`,
    `DTEND:${toIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(`【刷卡登錄】${campaign.title}`)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
    campaign.registration.url ? `URL:${campaign.registration.url}` : '',
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`10 分鐘後開放登錄：${campaign.title}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${campaign.id}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildGoogleCalendarUrl(campaign: Campaign): string {
  const start = campaign.registration.openAt
    ? new Date(campaign.registration.openAt)
    : new Date(`${campaign.spendPeriod.start}T09:00:00+08:00`);
  const end = new Date(start.getTime() + 30 * 60 * 1000);

  const details = [
    campaign.registration.quota ? `名額：${campaign.registration.quota}` : '',
    campaign.registration.appPathHint ? `路徑：${campaign.registration.appPathHint}` : '',
    campaign.registration.url ? `登錄網址：${campaign.registration.url}` : '',
    ...campaign.notes,
  ]
    .filter(Boolean)
    .join('\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `【刷卡登錄】${campaign.title}`,
    dates: `${toIcsUtc(start)}/${toIcsUtc(end)}`,
    details,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
