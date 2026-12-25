import {
  Campaign,
  CampaignUserStatus,
  CardRule,
  CardRuleset,
  CreditCard,
} from '../types';

export interface ResolvedCardRuleset {
  validFrom: string | null;
  validUntil: string;
  label: string | null;
  sourceUrl: string;
  excludedCategories: string[];
  prerequisites: string[];
  rules: CardRule[];
  isExpired: boolean;
  isUpcomingOnly: boolean;
  upcomingRulesets: CardRuleset[];
  allRulesets: CardRuleset[];
  activeRulesetIndex: number;
}

/**
 * Return every rule across all periods of a card (or legacy top-level rules).
 */
export function getCardAllRules(card: CreditCard): CardRule[] {
  if (card.rulesets && card.rulesets.length > 0) {
    return card.rulesets.flatMap((rs) => rs.rules);
  }
  return card.rules ?? [];
}

/**
 * Resolve the effective CardRuleset for a given YYYY-MM-DD date.
 * - Prefers an active ruleset where validFrom <= today <= validUntil (latest validFrom wins).
 * - If none is active and past rulesets exist, falls back to the most recent past ruleset with isExpired=true.
 * - If only future rulesets exist, picks the earliest future ruleset with isUpcomingOnly=true.
 * - Falls back seamlessly to legacy card.rules when card.rulesets is omitted.
 */
export function resolveCardRuleset(
  card: CreditCard,
  today: string
): ResolvedCardRuleset {
  if (!card.rulesets || card.rulesets.length === 0) {
    return {
      validFrom: null,
      validUntil: card.validUntil,
      label: null,
      sourceUrl: card.sourceUrl,
      excludedCategories: card.excludedCategories,
      prerequisites: card.prerequisites ?? [],
      rules: card.rules ?? [],
      isExpired: isCardExpired(card.validUntil, today),
      isUpcomingOnly: false,
      upcomingRulesets: [],
      allRulesets: [],
      activeRulesetIndex: -1,
    };
  }

  const sorted = [...card.rulesets].sort((a, b) => {
    const fromCmp = a.validFrom.localeCompare(b.validFrom);
    if (fromCmp !== 0) return fromCmp;
    return a.validUntil.localeCompare(b.validUntil);
  });

  const upcomingRulesets = sorted.filter((rs) => rs.validFrom > today);

  let selectedIndex = -1;
  for (let i = 0; i < sorted.length; i += 1) {
    const rs = sorted[i];
    if (today >= rs.validFrom && today <= rs.validUntil) {
      selectedIndex = i;
    }
  }

  let isExpired = false;
  let isUpcomingOnly = false;

  if (selectedIndex === -1) {
    let latestPastIdx = -1;
    for (let i = 0; i < sorted.length; i += 1) {
      if (sorted[i].validUntil < today) {
        if (
          latestPastIdx === -1 ||
          sorted[i].validUntil >= sorted[latestPastIdx].validUntil
        ) {
          latestPastIdx = i;
        }
      }
    }
    if (latestPastIdx !== -1) {
      selectedIndex = latestPastIdx;
      isExpired = true;
    } else {
      selectedIndex = 0;
      isUpcomingOnly = true;
    }
  }

  const selected = sorted[selectedIndex];
  return {
    validFrom: selected.validFrom,
    validUntil: selected.validUntil,
    label: selected.label ?? null,
    sourceUrl: selected.sourceUrl ?? card.sourceUrl,
    excludedCategories: selected.excludedCategories ?? card.excludedCategories,
    prerequisites: selected.prerequisites ?? card.prerequisites ?? [],
    rules: selected.rules,
    isExpired,
    isUpcomingOnly,
    upcomingRulesets,
    allRulesets: sorted,
    activeRulesetIndex: selectedIndex,
  };
}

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
