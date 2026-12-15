/**
 * Links on the More page. Later tasks append their screens here.
 * `to` is relative to the OS root; MorePage steps up one route before linking.
 */
export const MORE_LINKS = [
  { to: 'shift', labelKey: 'nav.shift' },
  { to: 'audit', labelKey: 'nav.audit' },
  { to: 'insights', labelKey: 'nav.insights', roles: ['manager', 'owner', 'founder'] },
  { to: 'attention', labelKey: 'nav.attention', roles: ['manager', 'owner', 'founder'] },
  { to: 'pilot', labelKey: 'nav.pilot' },
  { to: 'promises', labelKey: 'nav.promises' },
  { to: 'founder', labelKey: 'nav.founder', roles: ['owner', 'founder'] },
  { to: 'export', labelKey: 'nav.export', roles: ['manager', 'owner', 'founder'] },
  { to: 'register', labelKey: 'nav.register', roles: ['manager', 'owner', 'founder'] },
  { to: 'setup', labelKey: 'nav.setup', roles: ['manager', 'owner', 'founder'] },
  { to: 'onboarding', labelKey: 'nav.onboarding', roles: ['manager', 'owner', 'founder'] },
  { to: 'staff', labelKey: 'nav.staff', roles: ['manager', 'owner', 'founder'] },
  { to: 'import/rooms', labelKey: 'nav.importRooms', roles: ['manager', 'owner', 'founder'] },
  { to: 'import/reservations', labelKey: 'nav.importReservations', roles: ['manager', 'owner', 'founder'] },
  { to: 'settings', labelKey: 'nav.settings', roles: ['manager', 'owner', 'founder'] },
]
