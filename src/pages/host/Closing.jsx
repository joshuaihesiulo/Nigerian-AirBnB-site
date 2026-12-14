import { COPY } from './hostCopy.js'
import OpenButton from './OpenButton.jsx'

export default function Closing({ onOpen, opening }) {
  const c = COPY.closing
  return (
    <section className="bg-gray-900">
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-24">
        <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">{c.title}</h2>
        <div className="mt-8">
          <OpenButton label={c.open} onOpen={onOpen} opening={opening} inverse />
        </div>
      </div>
    </section>
  )
}
