import { Campaign } from '../types';

function toGCalUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildGoogleCalendarUrl(campaign: Campaign): string {
  const start = campaign.registration.openAt
    ? new Date(campaign.registration.openAt)
    : new Date(`${campaign.spendPeriod.start}T09:00:00+08:00`);
  const end = new Date(start.getTime() + 30 * 60 * 1000);

  const details = [
    campaign.registration.quota ? `名額：${campaign.registration.quota}` : '',
    campaign.registration.appPathHint ? `路徑：${campaign.registration.appPathHint}` : '',
    campaign.registration.url ? `網址：${campaign.registration.url}` : '',
    ...campaign.notes,
  ]
    .filter(Boolean)
    .join('\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `【刷卡登錄】${campaign.title}`,
    dates: `${toGCalUtc(start)}/${toGCalUtc(end)}`,
    details,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
