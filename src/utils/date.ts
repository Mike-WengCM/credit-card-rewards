import { Campaign, CampaignUserStatus } from '../types';

/**
 * Return today's date string (YYYY-MM-DD) in Asia/Taipei timezone.
 */
export function getTaipeiToday(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    const taipeiMs = now.getTime() + 8 * 60 * 60 * 1000;
    return new Date(taipeiMs).toISOString().slice(0, 10);
  }
}

/**
 * Return true when a card's validUntil (YYYY-MM-DD) is strictly before today.
 */
export function isCardExpired(
  validUntil: string | null | undefined,
  today: string
): boolean {
  if (!validUntil || !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) {
    return false;
  }
  return today > validUntil;
}

function getIsoWeekKey(today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7
  );
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Return the current period key (YYYY-MM / YYYY-Qn / YYYY-Wnn) for recurring
 * registration campaigns, or null for one-time / whole-period campaigns.
 */
export function getCampaignPeriodKey(
  campaign: Campaign,
  today: string
): string | null {
  if (!campaign.registration.required || !/^\d{4}-\d{2}-\d{2}$/.test(today)) {
    return null;
  }
  const rule = campaign.registration.recurrenceRule ?? '';
  if (rule.includes('每月')) {
    return today.slice(0, 7);
  }
  if (rule.includes('每季')) {
    const year = today.slice(0, 4);
    const month = Number(today.slice(5, 7));
    const quarter = Math.ceil(month / 3);
    return `${year}-Q${quarter}`;
  }
  if (rule.includes('每週')) {
    return getIsoWeekKey(today);
  }
  return null;
}

/**
 * Reset registered/skipped states back to pending when a recurring campaign
 * enters a new month, quarter, or week.
 */
export function resetStaleCampaignStates(
  campaigns: Campaign[],
  states: Record<string, CampaignUserStatus>,
  periods: Record<string, string>,
  today: string
): {
  states: Record<string, CampaignUserStatus>;
  periods: Record<string, string>;
  statesChanged: boolean;
  periodsChanged: boolean;
} {
  let nextStates = states;
  let nextPeriods = periods;
  let statesChanged = false;
  let periodsChanged = false;

  for (const c of campaigns) {
    const currentPeriod = getCampaignPeriodKey(c, today);
    if (!currentPeriod) continue;
    const st = nextStates[c.id];
    if (st !== 'registered' && st !== 'skipped') continue;

    const recordedPeriod = nextPeriods[c.id];
    if (recordedPeriod && recordedPeriod !== currentPeriod) {
      if (!statesChanged) {
        nextStates = { ...nextStates };
        statesChanged = true;
      }
      if (!periodsChanged) {
        nextPeriods = { ...nextPeriods };
        periodsChanged = true;
      }
      delete nextStates[c.id];
      delete nextPeriods[c.id];
    } else if (!recordedPeriod) {
      if (!periodsChanged) {
        nextPeriods = { ...nextPeriods };
        periodsChanged = true;
      }
      nextPeriods[c.id] = currentPeriod;
    }
  }

  return {
    states: nextStates,
    periods: nextPeriods,
    statesChanged,
    periodsChanged,
  };
}
