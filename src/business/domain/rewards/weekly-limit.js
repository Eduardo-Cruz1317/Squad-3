export const WEEKLY_TIME_ZONE = 'America/Sao_Paulo';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const WEEKDAY_INDEX = Object.freeze({
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
});

function partsToObject(parts) {
  return Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
}

function getZonedDateParts(date) {
  const parts = partsToObject(new Intl.DateTimeFormat('en-US', {
    timeZone: WEEKLY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).formatToParts(date));

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: WEEKDAY_INDEX[parts.weekday],
  };
}

function getTimeZoneOffsetMs(date) {
  const parts = partsToObject(new Intl.DateTimeFormat('en-US', {
    timeZone: WEEKLY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date));

  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - date.getTime();
}

function localMidnightToUtc(year, month, day) {
  const guess = Date.UTC(year, month - 1, day, 0, 0, 0);
  const firstOffset = getTimeZoneOffsetMs(new Date(guess));
  let timestamp = guess - firstOffset;
  const correctedOffset = getTimeZoneOffsetMs(new Date(timestamp));
  if (correctedOffset !== firstOffset) timestamp = guess - correctedOffset;
  return new Date(timestamp);
}

/**
 * Janela semanal fixa: começa na segunda-feira 00:00 em America/Sao_Paulo
 * e renova na segunda seguinte 00:00. Retorna instantes em UTC.
 */
export function getWeeklyWindow(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) throw new TypeError('Data inválida para calcular a semana.');

  const { year, month, day, weekday } = getZonedDateParts(date);
  const monday = new Date(Date.UTC(year, month - 1, day - weekday));
  const weekStart = localMidnightToUtc(
    monday.getUTCFullYear(),
    monday.getUTCMonth() + 1,
    monday.getUTCDate(),
  );

  return {
    weekStart,
    nextResetAt: new Date(weekStart.getTime() + WEEK_MS),
  };
}

export function computeWeeklyLimitState({ limit, used, nextResetAt }) {
  const safeUsed = Number.isSafeInteger(used) && used > 0 ? used : 0;

  if (limit === null || limit === undefined) {
    return {
      weeklyLimit: null,
      weeklyUsed: safeUsed,
      weeklyRemaining: null,
      weeklyResetsAt: null,
    };
  }

  return {
    weeklyLimit: limit,
    weeklyUsed: safeUsed,
    weeklyRemaining: Math.max(0, limit - safeUsed),
    weeklyResetsAt: nextResetAt instanceof Date ? nextResetAt.toISOString() : nextResetAt ?? null,
  };
}
