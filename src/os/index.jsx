import { Navigate, Route, Routes } from 'react-router-dom'
import { OsShell } from './ui/OsShell'
import { RoomBoard } from './ui/RoomBoard'
import { SetupRooms } from './ui/SetupRooms'
import { TodayLists } from './ui/stay/TodayLists'
import { ReservationForm } from './ui/stay/ReservationForm'
import { StayPage } from './ui/stay/StayPage'
import { UnverifiedQueue } from './ui/UnverifiedQueue'
import { Search } from './ui/Search'
import { ConflictInbox } from './ui/ConflictInbox'
import { SettingsPage } from './ui/SettingsPage'
import { HotelNow } from './ui/HotelNow'
import { MorePage } from './ui/MorePage'
import { ShiftPage } from './ui/ShiftPage'
import { AuditPage } from './ui/AuditPage'
import { InsightsPage } from './ui/InsightsPage'
import { AttentionPage } from './ui/AttentionPage'
import { ExportPage } from './ui/ExportPage'
import { GuestRegister } from './ui/GuestRegister'
import { PilotPage } from './ui/PilotPage'
import { PromisesPage } from './ui/PromisesPage'
import { FounderChecklist } from './ui/FounderChecklist'
import { OnboardingPage } from './ui/OnboardingPage'
import { StaffPage } from './ui/StaffPage'
import { ImportRooms } from './ui/ImportRooms'
import { ImportReservations } from './ui/ImportReservations'

// Offline cold start: the service worker is registered the first time the OS opens.
if (import.meta.env.PROD) import('./pwa.js').catch(() => {})

/**
 * Route element for `/host/os/*` (mounted by App.jsx in Task 8, lazy-loaded):
 *   <Route path="/host/os/*" element={<OsApp />} />
 * Children: `board` (default), `today`, `reserve`, `stay/:bookingId` and `setup`.
 */
export default function OsApp() {
  return (
    <Routes>
      <Route element={<OsShell />}>
        <Route index element={<Navigate to="board" replace />} />
        <Route path="board" element={<RoomBoard />} />
        <Route path="now" element={<HotelNow />} />
        <Route path="more" element={<MorePage />} />
        <Route path="shift" element={<ShiftPage />} />
        <Route path="audit" element={<AuditPage />} />
        <Route path="insights" element={<InsightsPage />} />
        <Route path="attention" element={<AttentionPage />} />
        <Route path="pilot" element={<PilotPage />} />
        <Route path="promises" element={<PromisesPage />} />
        <Route path="founder" element={<FounderChecklist />} />
        <Route path="export"element={<ExportPage />} />
        <Route path="register" element={<GuestRegister />} />
        <Route path="today" element={<TodayLists />} />
        <Route path="reserve" element={<ReservationForm />} />
        <Route path="stay/:bookingId" element={<StayPage />} />
        <Route path="payments" element={<UnverifiedQueue />} />
        <Route path="search" element={<Search />} />
        <Route path="conflicts" element={<ConflictInbox />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="setup" element={<SetupRooms />} />
        <Route path="onboarding" element={<OnboardingPage />} />
        <Route path="staff" element={<StaffPage />} />
        <Route path="import/rooms" element={<ImportRooms />} />
        <Route path="import/reservations" element={<ImportReservations />} />
        <Route path="*" element={<Navigate to="board" replace />} />
      </Route>
    </Routes>
  )
}
