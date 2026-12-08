// Works out which reminders each person gets today. Plain data in, messages out (easy to test).
const addDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// 1.9.70: each person picks how many days before the trip the packing countdown comes (1–7, default 2)
// and the hour it arrives (6am–10pm their own time, default 9am).
const prefsOf = settings => {
  const p = (settings && settings.push) || {};
  const days = Math.round(Number(p.packDays));
  const hour = Math.round(Number(p.hour));
  return { packDays: days >= 1 && days <= 7 ? days : 2, hour: hour >= 6 && hour <= 22 ? hour : 9, tz: typeof p.tz === 'string' && p.tz ? p.tz : 'Asia/Kuala_Lumpur' };
};
// the person's date and hour at a moment, in their time zone
function localNow(at, tz) {
  let f;
  try {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  } catch (_) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  }
  const p = Object.fromEntries(f.formatToParts(at).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour % 24 };
}
const kindsOf = settings => ({ pack: true, start: true, flight: true, hotel: true, settle: true, ...((settings.push && settings.push.kinds) || {}) });

// trip: the trip document (+ id); plan: its plan documents; uid: the person; today: 'YYYY-MM-DD' (Malaysia)
function remindersFor({ trip, plan, uid, today, kinds, packDays = 2 }) {
  const out = [],
    name = trip.name || 'Your trip',
    t1 = addDays(today, 1),
    tp = addDays(today, packDays);
  if (trip.deleted) return out;
  if (kinds.pack && trip.startDate === tp) {
    const left = (trip.checklist || []).filter(x => (!x.owner || x.owner === uid) && !(x.doneBy ? x.doneBy[uid] : x.done));
    out.push({
      tag: `pack-${trip.id}`,
      title: packDays === 1 ? `🧳 ${name} is tomorrow` : `🧳 ${name} is in ${packDays} days`,
      body: left.length ? `Time to start packing · ${left.length} thing${left.length === 1 ? '' : 's'} left on your checklist: ${left.slice(0, 3).map(x => x.text).join(', ')}${left.length > 3 ? '…' : ''}` : 'Time to start packing!',
      trip: trip.id,
      tab: 'plan',
    });
  }
  if (kinds.start && trip.startDate === today) out.push({ tag: `start-${trip.id}`, title: `🎉 ${name} starts today`, body: 'Have a great trip! Tap to see today’s plan.', trip: trip.id, tab: 'plan' });
  for (const b of plan) {
    if (b.kind !== 'booking' || b.deleted) continue;
    if (kinds.flight && b.btype === 'flight' && b.date === t1)
      out.push({
        tag: `flight-${b.id}`,
        title: `✈️ Flight tomorrow${b.time ? ' at ' + b.time : ''}`,
        body: [b.title, b.from && b.to ? `${b.from} → ${b.to}` : '', b.ref ? `Booking ${b.ref}` : ''].filter(Boolean).join(' · '),
        trip: trip.id,
        tab: 'plan',
      });
    if (kinds.hotel && b.btype === 'hotel' && b.date === today)
      out.push({ tag: `hotel-${b.id}`, title: `🏨 Check-in today${b.time ? ' from ' + b.time : ''}`, body: [b.title, b.loc].filter(Boolean).join(' · '), trip: trip.id, tab: 'plan' });
  }
  if (kinds.settle && trip.endDate && addDays(trip.endDate, 1) === today && (trip.participantUids || []).length > 1)
    out.push({ tag: `settle-${trip.id}`, title: `💸 ${name} has ended`, body: 'Open Balances to see who owes whom and settle up.', trip: trip.id, tab: 'money' });
  return out;
}
module.exports = { remindersFor, kindsOf, prefsOf, localNow, addDays };
