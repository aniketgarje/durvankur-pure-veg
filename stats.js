// All report periods end on today's date in Indian Standard Time.
const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
});
export const events = ["visit", "google_review", "instagram", "whatsapp"];
export function dayKey(date = new Date()) {
  const parts = Object.fromEntries(dayFormatter.formatToParts(date).map(p => [p.type,p.value]));
  return parts.year + "-" + parts.month + "-" + parts.day;
}
export function periodDays(count, now = new Date()) {
  const today = dayKey(now);
  const [y,m,d] = today.split("-").map(Number);
  return Array.from({length:count}, (_,i) => {
    const date = new Date(Date.UTC(y,m-1,d-(count-1-i)));
    return date.toISOString().slice(0,10);
  });
}
export function summarize(raw, days) {
  const totals=Object.fromEntries(events.map(k => [k,0]));
  const rows=days.map(day => {
    const row={day,...Object.fromEntries(events.map(k => [k,0]))};
    const users=raw?.[day];
    if(users && typeof users === "object"){
      for (const data of Object.values(users)) {
        if(!data || typeof data !== "object") continue;
        for (const key of events) {
          if(typeof data[key] === "number" && Number.isFinite(data[key]) && data[key]>0 && data[key] <= 8640000000000000 && dayKey(new Date(data[key])) === day) {
            totals[key]++; row[key]++;
          }
        }
      }
    }
    return row;
  });
  return { totals, rows };
}
