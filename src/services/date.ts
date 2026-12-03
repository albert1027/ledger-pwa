export interface CalendarDayCell {
  date: string; // YYYY-MM-DD
  dayNumber: number;
  inCurrentMonth: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getTodayString(): string {
  return formatLocalDate(new Date());
}

export function getCurrentMonthString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
}

export function getCurrentYearString(): string {
  return String(new Date().getFullYear());
}

export function parseMonthString(monthStr: string): { year: number; month: number } {
  const [y, m] = monthStr.split('-').map(Number);
  return {
    year: Number.isFinite(y) ? y : new Date().getFullYear(),
    month: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 1,
  };
}

export function formatMonthString(year: number, month: number): string {
  return `${year}-${pad2(month)}`;
}

export function shiftMonth(monthStr: string, delta: number): string {
  const { year, month } = parseMonthString(monthStr);
  const d = new Date(year, month - 1 + delta, 1);
  return formatMonthString(d.getFullYear(), d.getMonth() + 1);
}

export function getMonthGridDays(year: number, month: number): CalendarDayCell[] {
  const firstDay = new Date(year, month - 1, 1);
  const startWeekday = firstDay.getDay(); // 0 = Sunday
  const daysInMonth = new Date(year, month, 0).getDate();
  const totalCells = startWeekday + daysInMonth <= 35 ? 35 : 42;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(year, month - 1, 1 - startWeekday + i);
    cells.push({
      date: formatLocalDate(d),
      dayNumber: d.getDate(),
      inCurrentMonth: d.getFullYear() === year && d.getMonth() + 1 === month,
    });
  }
  return cells;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatMonthLabel(monthStr: string): string {
  const { year, month } = parseMonthString(monthStr);
  return `${MONTH_SHORT[month - 1]} ${year}`;
}

export function formatShortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(y, m - 1, d);
  return `${WEEKDAY_SHORT[dt.getDay()]}, ${MONTH_SHORT[m - 1]} ${d}, ${y}`;
}

export function formatCompactDayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return `${MONTH_SHORT[m - 1]} ${d}`;
}

export function getMonthDateBounds(monthStr: string): {
  startDate: string;
  endDate: string;
  daysInMonth: number;
} {
  const { year, month } = parseMonthString(monthStr);
  const daysInMonth = new Date(year, month, 0).getDate();
  return {
    startDate: `${year}-${pad2(month)}-01`,
    endDate: `${year}-${pad2(month)}-${pad2(daysInMonth)}`,
    daysInMonth,
  };
}

export function daysBetweenInclusive(startDate: string, endDate: string): number {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 1;
  const s = Date.UTC(sy, sm - 1, sd);
  const e = Date.UTC(ey, em - 1, ed);
  return Math.max(1, Math.round((e - s) / 86_400_000) + 1);
}
