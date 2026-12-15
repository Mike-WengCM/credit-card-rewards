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
