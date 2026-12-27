import { useEffect, useRef } from 'react'

// Shared with Login's splash so the logo doesn't jump in size or position
// when the splash hands off to this overlay.
const SPLASH_LOGO_CLASS = 'w-72 md:w-[28rem]'

const MOVE_MS = 700
const REVEAL_MS = 800
// If the page's own logo never shows up (slow chunk, unexpected redirect),
// fade out rather than leave the app stuck behind the overlay.
const TARGET_TIMEOUT_MS = 5000

// The whole cover minus a circular hole of radius `r` around (x, y). The outer
// box is oversized so resizing or rotating mid-animation can't expose an edge.
const bubbleClip = (x: number, y: number, r: number) =>
  `path(evenodd, "M -9999 -9999 H 9999 V 9999 H -9999 Z ` +
  `M ${x - r} ${y} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z")`

// Uncropped logo, with the same five points as SideNav's crop so it can animate to it.
const UNCROPPED = 'polygon(0% 0%, 100% 0%, 100% 20%, 100% 100%, 0% 100%)'

export function SplashLogo({ className = '' }: { className?: string }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}atlas-wordmark-dark.png`}
      alt="ATLAS"
      className={`${SPLASH_LOGO_CLASS} ${className}`}
    />
  )
}

// Layout renders separate mobile and desktop logos and hides one with CSS;
// the hidden one measures zero wide. The collapsed side nav crops its logo with
// a clip-path, which the gliding logo has to end up matching.
function findPageLogo(): { rect: DOMRect; clipPath: string } | null {
  for (const el of document.querySelectorAll('[data-page-logo]')) {
    const rect = el.getBoundingClientRect()
    if (rect.width > 0) return { rect, clipPath: getComputedStyle(el).clipPath }
  }
  return null
}

// Covers the first page after sign-in: the big centered logo glides onto the
// page's own logo, then a bubble grows out of it to uncover the page.
export function SignInReveal({ onDone }: { onDone: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const coverRef = useRef<HTMLDivElement>(null)
  const logoRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    const cover = coverRef.current
    const logo = logoRef.current
    if (!root || !cover || !logo) return

    // The global reduced-motion rule only reaches CSS animations, not these.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onDone()
      return
    }

    let frame = 0
    const animations: Animation[] = []
    const startedAt = performance.now()

    function play(el: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      const animation = el.animate(keyframes, { fill: 'both', ...options })
      animations.push(animation)
      return animation
    }

    function waitForPage() {
      const target = findPageLogo()
      if (target) {
        const { rect: to, clipPath } = target
        const from = logo!.getBoundingClientRect()
        play(
          logo!,
          [
            { transform: 'none', clipPath: clipPath === 'none' ? 'none' : UNCROPPED },
            {
              transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})`,
              clipPath,
            },
          ],
          { duration: MOVE_MS, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
        )
        const x = to.left + to.width / 2
        const y = to.top + to.height / 2
        // Far enough to pass the corner farthest from the logo.
        const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
        play(cover!, [{ clipPath: bubbleClip(x, y, 0) }, { clipPath: bubbleClip(x, y, radius) }], {
          duration: REVEAL_MS,
          delay: MOVE_MS,
          easing: 'cubic-bezier(0.45, 0, 0.55, 1)',
        }).onfinish = onDone
      } else if (performance.now() - startedAt > TARGET_TIMEOUT_MS) {
        play(root!, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 }).onfinish = onDone
      } else {
        frame = requestAnimationFrame(waitForPage)
      }
    }

    waitForPage()

    return () => {
      cancelAnimationFrame(frame)
      animations.forEach((animation) => animation.cancel())
    }
  }, [onDone])

  return (
    <div ref={rootRef} aria-hidden="true" className="fixed inset-0 z-[100] overflow-hidden">
      <div ref={coverRef} className="absolute inset-0 bg-surface" />
      <div className="relative flex h-dvh items-center justify-center">
        <div ref={logoRef} className="origin-top-left">
          <SplashLogo />
        </div>
      </div>
    </div>
  )
}
