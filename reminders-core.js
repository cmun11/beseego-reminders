// Works out which reminders each person gets today. Plain data in, messages out (easy to test).
const addDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const kindsOf = settings => ({ pack: true, start: true, flight: true, hotel: true, settle: true, ...((settings.push && settings.push.kinds) || {}) });

// trip: the trip document (+ id); plan: its plan documents; uid: the person; today: 'YYYY-MM-DD' (Malaysia)
function remindersFor({ trip, plan, uid, today, kinds }) {
  const out = [],
    name = trip.name || 'Your trip',
    t1 = addDays(today, 1),
    t2 = addDays(today, 2);
  if (trip.deleted) return out;
  if (kinds.pack && trip.startDate === t2) {
    const left = (trip.checklist || []).filter(x => (!x.owner || x.owner === uid) && !(x.doneBy ? x.doneBy[uid] : x.done));
    out.push({
      tag: `pack-${trip.id}`,
      title: `🧳 ${name} is in 2 days`,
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
module.exports = { remindersFor, kindsOf, addDays };
