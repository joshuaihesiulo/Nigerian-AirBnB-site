import { Navigate, Route, Routes } from 'react-router-dom'
import { OsShell } from './ui/OsShell'
import { RoomBoard } from './ui/RoomBoard'
import { SetupRooms } from './ui/SetupRooms'

/**
 * Route element for `/host/os/*` (mounted by App.jsx in Task 8, lazy-loaded):
 *   <Route path="/host/os/*" element={<OsApp />} />
 * Children: `board` (default) and `setup`.
 */
export default function OsApp() {
  return (
    <Routes>
      <Route element={<OsShell />}>
        <Route index element={<Navigate to="board" replace />} />
        <Route path="board" element={<RoomBoard />} />
        <Route path="setup" element={<SetupRooms />} />
        <Route path="*" element={<Navigate to="board" replace />} />
      </Route>
    </Routes>
  )
}
