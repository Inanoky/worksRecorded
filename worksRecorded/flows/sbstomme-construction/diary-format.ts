const number = new Intl.NumberFormat("lv-LV", { maximumFractionDigits: 3 });

export function formatDuration(minutes: number | null): string {
  if (minutes === null) return "—";
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  const remainder = total % 60;
  if (!hours) return `${remainder} min`;
  return remainder
    ? `${number.format(hours)} h ${remainder} min`
    : `${number.format(hours)} h`;
}

export function formatAmount(amount: number | null, unit: string | null) {
  return amount === null
    ? "—"
    : `${number.format(amount)}${unit ? ` ${unit}` : ""}`;
}

export function formatDiaryDate(date: string | null) {
  if (!date) return "Bez datuma";
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}.`;
}
