// All wording for the Become-a-host page lives here so one test can guard it.
// Rules: no numbers, percentages, testimonials, hotel names, fee talk, AI,
// messaging-app, encryption or "guaranteed" claims. Say only what is built today.
export const COPY = {
  hero: {
    title: 'Run your hotel from one screen',
    body: 'Front desk, rooms and payments for independent Nigerian hotels, built around what your own staff record every day.',
    open: 'Open Hotel OS',
  },
  owner: {
    title: 'What you see as the owner',
    intro:
      'One screen called Hotel Now shows what needs your attention. Everything on it comes from what your own staff recorded, nothing is guessed.',
    sketchLabel: 'Layout sketch of the Hotel Now screen. Labels only, no real data.',
    items: [
      'Rooms awaiting inspection',
      'Bank transfers waiting to be verified',
      'Cash differences at shift close',
      'Guests due to check out today',
    ],
  },
  money: {
    title: 'Money you can trust',
    intro: 'Every naira is traceable to a person and a moment.',
    items: [
      'A payment is only reported until a manager verifies it.',
      'Every action leaves an audit entry you can read later.',
      'Recorded money is never edited or deleted. A mistake is fixed by a reversal that stays visible.',
    ],
  },
  offline: {
    title: 'Honest about the network',
    intro: 'Networks drop. The front desk keeps working through short drops, and it tells you the truth about it.',
    items: [
      'Recent rooms and bookings stay on the device, so the desk stays usable.',
      'Work done offline shows Saved on this phone until the server confirms it.',
      'Hotel OS never says a payment is confirmed before it reached the server.',
      'Very long outages are not covered yet. We would rather say so than promise it.',
    ],
  },
  privacy: {
    title: 'Guest privacy, as it works today',
    intro: 'Only what is already built, nothing promised ahead of time.',
    items: [
      'Staff sign in with their own PINs.',
      'Only devices you have enrolled can open your hotel.',
      'The screen locks itself when it sits idle.',
      'Guest consent is recorded at check-in.',
      'You can export your own data whenever you want it.',
    ],
  },
  days: {
    title: 'How the thirty days run',
    steps: [
      { title: 'Set up rooms and rates', body: 'Enter your rooms, room types and prices once.' },
      { title: 'Add staff and PINs', body: 'Each person gets their own PIN, so every action has a name on it.' },
      { title: 'Practice mode', body: 'Try check-ins and payments on a practice copy before any real guest is involved.' },
      { title: 'Go live with a daily paper check', body: 'Run for real, and compare the screen with your paper book each day until you trust it.' },
    ],
  },
  offer: {
    title: 'The pilot offer',
    body: 'The first hotel gets Hotel OS free during the thirty-day front desk pilot, and helps shape it.',
  },
  closing: {
    title: 'Ready to look at it?',
    open: 'Open Hotel OS',
  },
}
