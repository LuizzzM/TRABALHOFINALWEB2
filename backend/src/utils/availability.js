import { weekdayOf } from './clock.js';

const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const LESSON_MINUTES = 60;

// Horários (da grade `slots`) em que o professor atende na data informada.
// Compatibilidade: professor SEM nenhum registro de disponibilidade usa a grade padrão inteira.
// Com registros: vale a união das janelas ativas (semanais do dia da semana + da data),
// menos os bloqueios (available=false) que se sobrepõem ao horário.
export function computeAllowedTimes({ windows = [], date, slots }) {
  if (windows.length === 0) return new Set(slots);
  const wd = weekdayOf(date);
  const applies = (w) => w.active && (w.date ? w.date === date : w.weekday === wd);
  const open = windows.filter((w) => applies(w) && w.available);
  const blocks = windows.filter((w) => applies(w) && !w.available);
  const allowed = new Set();
  for (const t of slots) {
    const start = toMin(t);
    const end = start + LESSON_MINUTES;
    const inside = open.some((w) => toMin(w.startTime) <= start && end <= toMin(w.endTime));
    const blocked = blocks.some((b) => toMin(b.startTime) < end && toMin(b.endTime) > start);
    if (inside && !blocked) allowed.add(t);
  }
  return allowed;
}

// Duas janelas da mesma escopo (mesmo dia da semana ou mesma data) e do mesmo tipo se sobrepõem?
export function windowsOverlap(a, b) {
  const sameScope = a.date ? a.date === b.date : !b.date && a.weekday === b.weekday;
  return (
    sameScope &&
    a.available === b.available &&
    toMin(a.startTime) < toMin(b.endTime) &&
    toMin(b.startTime) < toMin(a.endTime)
  );
}
