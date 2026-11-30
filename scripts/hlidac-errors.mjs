// Detect only explicit exhaustion of the paid-database trial/subscription quota.
// Other MCP errors must remain failures so operational faults are not hidden.
export function isQuotaExhaustion(message) {
  if (typeof message !== 'string' || !message.trim()) return false;
  return /(?:zku[sš]ebn[ií]\s+limit|trial\s+limit|quota).{0,180}(?:vy[cč]erp|exhaust|used\s+up|reached)/iu.test(message);
}
