import { COPY } from './hostCopy.js'
import OpenButton from './OpenButton.jsx'

export default function Hero({ onOpen, opening }) {
  const c = COPY.hero
  return (
    <section className="bg-white">
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-28">
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-gray-900 sm:text-6xl">{c.title}</h1>
        <p className="mt-5 max-w-xl text-base text-gray-700 sm:text-xl">{c.body}</p>
        <div className="mt-8">
          <OpenButton label={c.open} onOpen={onOpen} opening={opening} />
        </div>
      </div>
    </section>
  )
}
