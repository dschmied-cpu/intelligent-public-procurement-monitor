export function selectTenderDeadline(values, today) {
  const dates = [...new Set((Array.isArray(values) ? values : [values])
    .filter(value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
    .filter(value => {
      const parsed = new Date(value + 'T00:00:00Z');
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    }))].sort();
  const active = dates.find(value => value >= today);
  return active || dates[0] || '';
}

// A restricted procedure without a tender-submission deadline can remain open
// for applications only until its separately published participation deadline.
export function isTenderCurrent(tender, today) {
  if (tender?.deadline) return tender.deadline >= today;
  if (tender?.procedureType === 'restricted' && tender?.participationDeadline) {
    return tender.participationDeadline >= today;
  }
  // Preserve records whose relevant deadline is genuinely missing, but keep
  // them visibly unverified instead of silently inventing an expiry date.
  return true;
}
