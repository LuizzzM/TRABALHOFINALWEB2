// Data e hora "de parede" da escola (fuso configurável), no mesmo formato usado pelas aulas.
// Evita toISOString(), que sempre devolve UTC e erra a data/hora local perto da meia-noite.
export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

export function localDateTime(instant, timeZone = DEFAULT_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type) => parts.find((p) => p.type === type).value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  };
}

// true se a data/hora (local da escola) já passou ou é agora.
export function isPastLocal(date, time, now, timeZone) {
  const cur = localDateTime(now, timeZone);
  return date < cur.date || (date === cur.date && time <= cur.time);
}

// Instante UTC em que começa o dia local `date` (YYYY-MM-DD) no fuso da escola.
export function localDayStartUtc(date, timeZone = DEFAULT_TIME_ZONE) {
  const guess = new Date(`${date}T00:00:00Z`);
  const local = localDateTime(guess, timeZone);
  const asUtc = Date.parse(`${local.date}T${local.time}:00Z`);
  return new Date(guess.getTime() - (asUtc - guess.getTime()));
}

// Dia da semana (0=domingo..6=sábado) de uma data de calendário.
export const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
