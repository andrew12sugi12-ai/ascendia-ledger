// What an audit entry holds is written for the record, as JSON. This makes the
// one line that says what it was about.

const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/;

function readable(value: string | number) {
  if (typeof value === "string" && DATE.test(value)) {
    return new Date(value).toLocaleDateString("id-ID");
  }
  const number = Number(value);
  return Math.abs(number) >= 1000 && String(number) === String(value)
    ? number.toLocaleString("id-ID")
    : String(value);
}

/** "customer: Toko Maju · total amount: 12.000.000", without ids and long lists. */
export function auditSummary(detail: string): string {
  let data: unknown;
  try {
    data = JSON.parse(detail);
  } catch {
    return detail; // plain words
  }
  if (typeof data !== "object" || data === null) return detail;
  return Object.entries(data)
    .filter(([key, value]) => !/^id$|Id$/.test(key) && /^(string|number)$/.test(typeof value))
    .filter(([, value]) => value !== "")
    .map(([key, value]) => {
      const name = key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
      return `${name}: ${readable(value)}`;
    })
    .join(" · ");
}
