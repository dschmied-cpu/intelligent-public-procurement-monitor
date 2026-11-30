export function selectTenderDeadline(values, today) {
  const dates = [...new Set((Array.isArray(values) ? values : [values])
    .filter(value => typeof value === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(value))
    .filter(value => {
      const parsed = new Date(value + 'T00:00:00Z');
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    }))].sort();
  const active = dates.find(value => value >= today);
  return active || dates[0] || '';
}
