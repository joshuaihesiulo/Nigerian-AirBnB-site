import { COPY } from './hostCopy.js'

export default function PilotOffer() {
  const c = COPY.offer
  return (
    <section className="bg-white">
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="rounded-2xl border border-gold-200 bg-gold-50 p-6 sm:p-10">
          <h2 className="text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">{c.title}</h2>
          <p className="mt-4 max-w-2xl text-base text-gray-800 sm:text-lg">{c.body}</p>
        </div>
      </div>
    </section>
  )
}
