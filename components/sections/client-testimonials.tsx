"use client"

import { useCallback, useEffect, useId, useRef, useState } from "react"
import { useSectionProgress } from "@/lib/use-section-progress"
import Image from "next/image"
import { Quote, Star } from "lucide-react"
import { AnimatedSection } from "../animations/animated-section"
import { SectionHeader } from "../layout/section-header"
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from "@/components/ui/carousel"
import { clientTestimonials } from "@/data/client-testimonials"
import { cn } from "@/lib/utils"

const STAR_CLASS =
  "h-4 w-4 shrink-0 sm:h-[1.125rem] sm:w-[1.125rem] text-transparent"
const STAR_GLOW =
  "drop-shadow-[0_0_5px_rgba(232,196,90,0.35)] sm:drop-shadow-[0_0_6px_rgba(232,196,90,0.4)]"

function StarRating({ rating }: { rating: 4 | 4.5 | 5 }) {
  const uid = useId().replace(/:/g, "")
  const goldId = `${uid}-star-gold`
  const steelId = `${uid}-star-steel`

  const full = Math.floor(rating)
  const half = rating % 1 >= 0.5
  const empty = 5 - full - (half ? 1 : 0)
  const label = `${rating} out of 5 — direct engagement feedback`

  return (
    <div className="relative flex items-center gap-2.5">
      <svg className="pointer-events-none absolute h-0 w-0 overflow-hidden" aria-hidden focusable="false">
        <defs>
          <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fff9ed" />
            <stop offset="28%" stopColor="#f3df8a" />
            <stop offset="55%" stopColor="#d4a21a" />
            <stop offset="82%" stopColor="#a67c14" />
            <stop offset="100%" stopColor="#5c4512" />
          </linearGradient>
          <linearGradient id={steelId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(150,155,170,0.42)" />
            <stop offset="48%" stopColor="rgba(72,74,84,0.5)" />
            <stop offset="100%" stopColor="rgba(38,40,48,0.55)" />
          </linearGradient>
        </defs>
      </svg>

      <div className="flex items-center gap-1" role="img" aria-label={label}>
        {Array.from({ length: full }, (_, i) => (
          <Star
            key={`f-${i}`}
            className={cn(STAR_CLASS, STAR_GLOW)}
            fill={`url(#${goldId})`}
            stroke="rgba(28,24,18,0.42)"
            strokeWidth={0.65}
            aria-hidden
          />
        ))}
        {half ? (
          <span
            className="relative inline-flex h-4 w-4 shrink-0 sm:h-[1.125rem] sm:w-[1.125rem]"
            aria-hidden
          >
            <Star
              className={cn(STAR_CLASS, "absolute inset-0 h-full w-full")}
              fill={`url(#${steelId})`}
              stroke="rgba(255,255,255,0.07)"
              strokeWidth={0.55}
            />
            <span className="absolute inset-y-0 left-0 w-[50%] overflow-hidden">
              <Star
                className={cn(STAR_CLASS, STAR_GLOW)}
                fill={`url(#${goldId})`}
                stroke="rgba(28,24,18,0.42)"
                strokeWidth={0.65}
              />
            </span>
          </span>
        ) : null}
        {Array.from({ length: empty }, (_, i) => (
          <Star
            key={`e-${i}`}
            className={cn(STAR_CLASS, "opacity-[0.92]")}
            fill={`url(#${steelId})`}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth={0.55}
            aria-hidden
          />
        ))}
      </div>
      <span className="bg-gradient-to-br from-[#fff6e0] via-[#e8c547] to-[#7a5612] bg-clip-text font-mono text-[11px] font-semibold tabular-nums text-transparent drop-shadow-[0_0_12px_rgba(212,162,26,0.2)] sm:text-xs">
        {rating}
      </span>
    </div>
  )
}

function Avatar({
  name,
  avatarSrc,
  avatarAlt,
  siteImageSrc,
  siteImageAlt,
}: {
  name: string
  avatarSrc?: string
  avatarAlt?: string
  siteImageSrc?: string
  siteImageAlt?: string
}) {
  if (siteImageSrc != null && siteImageSrc !== "") {
    return (
      <div className="relative h-14 w-[7.5rem] shrink-0 overflow-hidden rounded-lg border border-[var(--line-soft)] bg-black/20 ring-1 ring-primary/15 sm:h-16 sm:w-[9.5rem]">
        <Image
          src={siteImageSrc}
          alt={siteImageAlt ?? `${name} — website preview`}
          width={640}
          height={400}
          unoptimized
          className="h-full w-full object-cover object-left-top"
          sizes="152px"
        />
      </div>
    )
  }
  if (avatarSrc != null && avatarSrc !== "") {
    return (
      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border border-[var(--line-soft)] bg-black/20 ring-2 ring-primary/20 sm:h-16 sm:w-16">
        <Image
          src={avatarSrc}
          alt={avatarAlt ?? name}
          width={128}
          height={128}
          unoptimized
          className="h-full w-full object-cover"
          sizes="64px"
        />
      </div>
    )
  }
  const words = name.split(/\s+/).filter(Boolean)
  const initials =
    words.length >= 2
      ? `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase()
      : (words[0]?.[0]?.toUpperCase() ?? "?")
  return (
    <div
      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[var(--line-soft)] bg-primary/10 font-mono text-sm font-bold text-primary sm:h-16 sm:w-16 sm:text-base"
      aria-hidden
    >
      {initials || "?"}
    </div>
  )
}

const AUTOPLAY_MS = 5200

export function ClientTestimonials() {
  const [api, setApi] = useState<CarouselApi>()
  const [selected, setSelected] = useState(0)
  const [paused, setPaused] = useState(false)

  const onSelect = useCallback((embla: CarouselApi | undefined) => {
    if (embla == null) return
    setSelected(embla.selectedScrollSnap())
  }, [])

  useEffect(() => {
    if (api == null) return
    onSelect(api)
    api.on("reInit", onSelect)
    api.on("select", onSelect)
    return () => {
      api.off("select", onSelect)
      api.off("reInit", onSelect)
    }
  }, [api, onSelect])

  useEffect(() => {
    if (api == null || paused) return
    const id = window.setInterval(() => {
      api.scrollNext()
    }, AUTOPLAY_MS)
    return () => window.clearInterval(id)
  }, [api, paused])

  /* Ground shift (desktop only). scroll-craft: "the page ground shifts colour
     as you travel". A tint layer the size of the section fades in as the
     section approaches the centre of the viewport and out as it leaves —
     dark at both ends, warmest in the middle — so the testimonials read as a
     distinct place on the page rather than another card row. Opacity only;
     the tint is the accent token so it holds in light mode. Phones, coarse
     pointers and reduced motion never attach the hook: opacity stays 0. */
  const groundRef = useRef<HTMLDivElement>(null)
  useSectionProgress(groundRef, (p, el) => {
    const o = Math.sin(p * Math.PI)
    el.style.opacity = (o * 0.6).toFixed(3)
    el.dataset.scVerifyState = `ground:${Math.round(o * 100)}`
  })

  return (
    <AnimatedSection
      id="testimonials"
      className="relative scroll-mt-28 section-y overflow-x-clip"
    >
      <div
        ref={groundRef}
        data-sc-verify-state="ground:0"
        className="pointer-events-none absolute inset-0"
        style={{
          opacity: 0,
          background:
            "radial-gradient(ellipse 80% 70% at 50% 35%, color-mix(in srgb, var(--accent-glow) 22%, transparent), transparent 70%)",
        }}
        aria-hidden
      />
      <div className="pointer-events-none absolute left-1/3 top-1/4 h-72 w-72 rounded-full bg-primary/[0.05] blur-[90px]" aria-hidden />
      <div className="pointer-events-none absolute bottom-1/4 right-1/4 h-64 w-64 rounded-full bg-accent/[0.05] blur-[80px]" aria-hidden />

      <div className="relative mx-auto max-w-6xl px-4 md:px-6">
        <SectionHeader
          icon={<Quote className="h-4 w-4 text-primary" aria-hidden />}
          label="Client work"
          title={
            <>
              Past engagements,{" "}
              <span className="gradient-text">honest feedback</span>
            </>
          }
          subtitle="Short notes from people I’ve actually shipped with—sites, product web, pragmatic AI where it earns its place, and workflow automation. Direct relationships, not paid review widgets; no fabricated dollar figures."
        />
      </div>

      {/* Full-bleed carousel — cards run edge to edge like the consulting rail */}
      <div
        className="relative left-1/2 mt-10 w-screen max-w-[100vw] -translate-x-1/2 md:mt-12"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false)
        }}
      >
        <div
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-background to-transparent sm:w-20 md:w-28"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-background to-transparent sm:w-20 md:w-28"
          aria-hidden
        />

        <div className="relative overflow-hidden px-1 sm:px-6 md:px-10">
          <Carousel
            setApi={setApi}
            opts={{
              loop: true,
              align: "center",
              duration: 18,
              skipSnaps: false,
              dragFree: false,
            }}
            className="w-full"
          >
            <CarouselContent className="-ml-3 sm:-ml-5 md:-ml-6">
              {clientTestimonials.map((t) => (
                <CarouselItem
                  key={t.id}
                  className={cn(
                    "pl-3 sm:pl-5 md:pl-6",
                    "basis-[92%] sm:basis-[86%] md:basis-[74%] lg:basis-[62%] xl:basis-[52%]",
                  )}
                >
                  <figure
                    className={cn(
                      // testimonial-card: dark keeps the original card/40→card/12
                      // wash + black shadow (see .testimonial-card in globals.css) —
                      // on the light page that wash was indistinguishable from the
                      // near-white background, so `.light .testimonial-card`
                      // swaps to the same glass-fill/glass-shadow treatment already
                      // proven on the hero stat cards (rotating-stats.tsx), without
                      // touching a single dark-mode pixel.
                      "testimonial-card flex h-full min-h-[240px] flex-col rounded-2xl border p-5 backdrop-blur-xl transition-[border-color] duration-300 sm:min-h-[340px] sm:p-8",
                      "hover:border-primary/25",
                    )}
                  >
                    <div className="mb-5 flex items-start justify-between gap-4">
                      <Avatar
                        name={t.name}
                        avatarSrc={t.avatarSrc}
                        avatarAlt={t.avatarAlt}
                        siteImageSrc={t.siteImageSrc}
                        siteImageAlt={t.siteImageAlt}
                      />
                      <StarRating rating={t.rating} />
                    </div>
                    <blockquote className="flex-1 text-sm leading-relaxed text-muted-foreground/95 sm:text-[15px]">
                      <span className="text-primary/45">“</span>
                      {t.quote}
                      <span className="text-primary/45">”</span>
                    </blockquote>
                    <figcaption className="mt-6 border-t border-[var(--line-soft)] pt-5">
                      <cite className="not-italic">
                        <span className="block font-semibold tracking-tight text-foreground">{t.name}</span>
                        <span className="mt-1 block text-xs text-muted-foreground sm:text-sm">
                          {t.title} · {t.organization}
                        </span>
                      </cite>
                    </figcaption>
                  </figure>
                </CarouselItem>
              ))}
            </CarouselContent>
            <CarouselPrevious
              variant="outline"
              className="left-2 border-[var(--line-strong)] bg-background/80 text-foreground shadow-md backdrop-blur-md hover:bg-background hover:text-primary disabled:opacity-40 sm:left-4 md:left-6"
            />
            <CarouselNext
              variant="outline"
              className="right-2 border-[var(--line-strong)] bg-background/80 text-foreground shadow-md backdrop-blur-md hover:bg-background hover:text-primary disabled:opacity-40 sm:right-4 md:right-6"
            />
          </Carousel>
        </div>

        <div
          className="mt-8 flex justify-center gap-2 px-4"
          role="tablist"
          aria-label="Choose testimonial"
        >
          {clientTestimonials.map((t, i) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={selected === i}
              aria-label={`Show review ${i + 1}: ${t.name}`}
              className={cn(
                "h-2 rounded-full transition-all duration-300 ease-out",
                selected === i
                  ? "w-8 bg-primary"
                  : "w-2 bg-muted-foreground/30 hover:bg-muted-foreground/50",
              )}
              onClick={() => api?.scrollTo(i)}
            />
          ))}
        </div>
      </div>
    </AnimatedSection>
  )
}
