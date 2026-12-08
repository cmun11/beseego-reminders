// BE•See Go reminders. Runs every hour from 6am to 10pm on GitHub Actions (see README.md); each person
// gets theirs in the run that matches the hour they picked in the app (Settings → Reminders).
// Reads trips from Firestore with a READ-ONLY key and sends phone notifications with web push.
// Secrets it needs (GitHub → Settings → Secrets → Actions):
//   FIREBASE_SERVICE_ACCOUNT  the JSON key of the read-only "reminders" service account
//   VAPID_PRIVATE_KEY         the private push key (given to you with this folder)
// Optional: DRY_RUN=1 only prints what it would send.
const admin = require('firebase-admin');
const webpush = require('web-push');
const { remindersFor, kindsOf, prefsOf, localNow } = require('./reminders-core');

const VAPID_PUBLIC = 'BIpYIUJbp3fy0yl253WS5nrKYHjfnjMnax9Zr0fCJsZnhTGw_f94eCyjobZE40AkkF8bAU6mnv8dg2gHRVC2v5A';
const DRY = process.env.DRY_RUN === '1';

(async () => {
  const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
  if (!sa.project_id) throw new Error('FIREBASE_SERVICE_ACCOUNT secret is missing or not valid JSON');
  if (!DRY && !process.env.VAPID_PRIVATE_KEY) throw new Error('VAPID_PRIVATE_KEY secret is missing');
  admin.initializeApp({ credential: admin.credential.cert(sa) });
  if (!DRY) webpush.setVapidDetails('mailto:reminders@beseego.app', VAPID_PUBLIC, process.env.VAPID_PRIVATE_KEY.trim());
  const db = admin.firestore();
  // The hour this run is FOR comes from the schedule line that started it ("0 1 * * *" → 01:00 UTC),
  // so a run GitHub starts late still counts as its own hour and nobody gets a reminder twice.
  // Run by hand (Run workflow) → everyone's reminders for today, whatever hour they picked.
  const sched = (process.env.SCHEDULE || '').trim();
  const m = sched.match(/^\S+\s+(\d+)\s/);
  const hourly = process.env.MODE === 'hourly';
  const slot = new Date();
  if (m) slot.setUTCHours(+m[1], 0, 0, 0);
  // Started by the outside timer: this run is for the current hour (a start at 9:58 counts as 10:00).
  else if (hourly) slot.setTime(Math.round(slot.getTime() / 3600e3) * 3600e3);
  const anyHour = !m && !hourly;
  console.log(anyHour ? 'Run by hand: sending today’s reminders to everyone' : `Run for ${slot.toISOString().slice(0, 13)}:00 UTC`, DRY ? '· DRY RUN' : '');

  const users = await db.collection('users').get();
  let people = 0,
    sent = 0,
    gone = 0;
  const planCache = new Map();
  for (const u of users.docs) {
    const sd = await db.doc(`users/${u.id}/settings/app`).get();
    const settings = sd.exists ? sd.data() : {};
    const subs = (settings.push && settings.push.subs) || [];
    if (!subs.length) continue;
    const pref = prefsOf(settings),
      now = localNow(slot, pref.tz);
    if (!anyHour && now.hour !== pref.hour) continue; // not their hour
    const today = now.date;
    people++;
    const kinds = kindsOf(settings);
    const trips = await db.collection('trips').where('participantUids', 'array-contains', u.id).get();
    const msgs = [];
    for (const t of trips.docs) {
      const trip = { id: t.id, ...t.data() };
      if (!planCache.has(t.id)) planCache.set(t.id, (await db.collection(`trips/${t.id}/plan`).get()).docs.map(d => ({ id: d.id, ...d.data() })));
      msgs.push(...remindersFor({ trip, plan: planCache.get(t.id), uid: u.id, today, kinds, packDays: pref.packDays }));
    }
    for (const m of msgs.slice(0, 6)) {
      console.log(`  → ${u.id.slice(0, 6)}… ${m.title} | ${m.body}`);
      if (DRY) continue;
      for (const s of subs) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(m), { TTL: 6 * 3600, urgency: 'normal' });
          sent++;
        } catch (e) {
          if (e.statusCode === 404 || e.statusCode === 410) gone++;
          else console.log('    push failed:', e.statusCode || '', e.body || e.message);
        }
      }
    }
  }
  console.log(`Done · ${people} people due this hour · ${sent} notifications sent${gone ? ` · ${gone} old device(s) no longer subscribed (they can turn reminders on again in the app)` : ''}`);
})().catch(e => {
  console.error(e.message || e);
  process.exit(1);
});
