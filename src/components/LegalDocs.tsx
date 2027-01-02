import type { ReactNode } from 'react'
import { LEGAL_CONTACT_EMAIL, LEGAL_EFFECTIVE } from '../lib/legal'

// ATLAS's Privacy Policy, Terms of Use and open-source credits, in plain language.
// Keep these matching what ATLAS really does: a new field, outside service or sharing
// rule means updating the text here, then LEGAL_VERSION.

function H({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 mt-6 font-display text-lg font-semibold uppercase tracking-wide text-ink">{children}</h2>
}

function P({ children }: { children: ReactNode }) {
  return <p className="mb-3 text-sm leading-relaxed text-ink-dim">{children}</p>
}

function L({ items }: { items: ReactNode[] }) {
  return (
    <ul className="mb-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink-dim">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  )
}

const Contact = () =>
  LEGAL_CONTACT_EMAIL ? (
    <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="font-semibold text-accent-soft-ink underline">
      {LEGAL_CONTACT_EMAIL}
    </a>
  ) : (
    <>the ATLAS administrator, through your unit admin</>
  )

function Effective() {
  return <p className="mb-4 text-xs text-ink-muted">Effective {LEGAL_EFFECTIVE}</p>
}

export function PrivacyPolicy() {
  return (
    <div>
      <Effective />
      <P>
        This explains what ATLAS stores about you, who can see it, and what you can do about it.
      </P>

      <H>Who runs ATLAS</H>
      <P>
        ATLAS is run by the ATLAS administrator, a member of the unit, on their own time.{' '}
        <strong className="text-ink">
          ATLAS is not an official U.S. Army, Army National Guard or Department of Defense system
        </strong>
        , and none of them run or endorse it. Questions or requests about your information go to <Contact />.
      </P>

      <H>What ATLAS stores</H>
      <L
        items={[
          <>
            <strong className="text-ink">Your account:</strong> your email, when you sign in, and your two-factor and
            passkey setup. Your password is stored scrambled; nobody, including the ATLAS administrator, can read it.
          </>,
          <>
            <strong className="text-ink">Your Soldier record</strong>, entered by you or your unit&rsquo;s admins: name,
            rank, date of rank, DoD ID (EDIPI), ETS date, CAC expiration, phone, personal and military email, home
            address, emergency contact, blood type, sex, uniform sizes, last NCOER date, whether you get drill pay or have
            a GTCC, your platoon, squad and team, and a profile photo if you add one.
          </>,
          <>
            <strong className="text-ink">Records from your time in a unit:</strong> drill check-ins and attendance, AFT
            and weapons qualification results, counselings, tasks, SUTA, pay, gear and profile-change requests, and unit
            transfers.
          </>,
          <>
            <strong className="text-ink">Your device:</strong> if you turn on notifications, an address your phone uses
            to receive them. Your browser also keeps your sign-in and a few settings (like which unit you last used) on
            your device.
          </>,
        ]}
      />
      <P>
        ATLAS does <strong className="text-ink">not</strong> track your location, read your contacts, use analytics or
        tracking tools, or show ads. It keeps no medical records other than blood type.
      </P>

      <H>Why</H>
      <P>
        To run the unit&rsquo;s day-to-day business: rosters, drill attendance, readiness, requests, pre-filled forms,
        and reminders.
      </P>

      <H>Who can see it</H>
      <L
        items={[
          <>
            <strong className="text-ink">You.</strong>
          </>,
          <>
            <strong className="text-ink">Admins of the unit you&rsquo;re in.</strong> Each unit is walled off from the
            others. If you leave or transfer, your old unit&rsquo;s admins can no longer see your personal info, but they
            keep the unit&rsquo;s own records from your time there (like attendance and requests) with your name and
            rank on them. Your personal info moves with you to your new unit.
          </>,
          <>
            <strong className="text-ink">Soldiers in your platoon</strong> see your name, rank, phone number and photo in
            the My Platoon directory.
          </>,
          <>
            <strong className="text-ink">The ATLAS administrator</strong> sets up units and handles stuck transfers, and
            has technical access to the database to keep ATLAS running and fix problems. They use that access only for
            those reasons.
          </>,
          <>
            <strong className="text-ink">The services below</strong>, only to do their part.
          </>,
          <>If the law requires it.</>,
        ]}
      />
      <P>ATLAS never sells your information or shares it for advertising.</P>

      <H>Outside services ATLAS uses</H>
      <L
        items={[
          <>
            <strong className="text-ink">Supabase:</strong> stores ATLAS&rsquo;s data and files, handles sign-in, and runs
            ATLAS&rsquo;s server functions.
          </>,
          <>
            <strong className="text-ink">GitHub Pages:</strong> delivers the app to your browser, so it sees your IP
            address when ATLAS loads.
          </>,
          <>
            <strong className="text-ink">Push notification services</strong> from Google, Apple or Mozilla, depending on
            your phone and browser: if you turn notifications on, the text of each notification passes through them to
            reach you.
          </>,
          <>
            <strong className="text-ink">Google Maps:</strong> only when you tap an address, which opens it in Google
            Maps.
          </>,
        ]}
      />

      <H>Profile photos</H>
      <P>
        Profile photos are stored at a web address that isn&rsquo;t password-protected. Anyone who gets the exact link
        can see the photo. Only upload a photo you&rsquo;d be fine with others seeing.
      </P>

      <H>Keeping it safe</H>
      <P>
        ATLAS uses encrypted connections, walls each unit off from the others, requires admins to use two-factor sign-in
        or a passkey, and keeps unit admins from seeing Soldiers outside their unit. No system is perfectly secure, so
        keep your password to yourself and tell your unit admin if something looks wrong.
      </P>

      <H>Your choices</H>
      <L
        items={[
          <>
            <strong className="text-ink">Fix something wrong:</strong> request the change from your profile, or ask your
            unit admin.
          </>,
          <>
            <strong className="text-ink">Turn off notifications</strong> any time on your Profile page (Security, for
            admins) or in your phone&rsquo;s settings.
          </>,
          <>
            <strong className="text-ink">Get a copy of your information, or have it deleted:</strong> contact <Contact />.
          </>,
        ]}
      />

      <H>How long it&rsquo;s kept</H>
      <P>
        Your information stays in ATLAS while you have an account, including after a transfer, until you ask for it to
        be deleted.
      </P>

      <H>Changes</H>
      <P>
        If this policy changes, the date at the top changes too, and ATLAS asks you to agree again the next time you open
        it.
      </P>
    </div>
  )
}

export function TermsOfUse() {
  return (
    <div>
      <Effective />
      <P>By using ATLAS you agree to these terms. They&rsquo;re short; please read them.</P>

      <H>1. What ATLAS is</H>
      <P>
        ATLAS is an unofficial tool that helps units keep track of rosters, drills, readiness and requests.{' '}
        <strong className="text-ink">
          It is not an official U.S. Army, Army National Guard or Department of Defense system
        </strong>
        , and it doesn&rsquo;t replace official systems, official records or orders from your chain of command. If ATLAS
        disagrees with an official record or your chain of command, they&rsquo;re right and ATLAS is wrong.
      </P>

      <H>2. Your account</H>
      <L
        items={[
          'Keep your password and passkeys to yourself. Don\u2019t let anyone else use your account.',
          'Tell your unit admin right away if you think someone else got into your account.',
          'Keep the information you put in ATLAS accurate.',
        ]}
      />

      <H>3. Using ATLAS the right way</H>
      <L
        items={[
          'Use ATLAS only for unit business.',
          'Don\u2019t try to see information you aren\u2019t meant to see, or to get around ATLAS\u2019s security.',
          'Don\u2019t copy or pass on other Soldiers\u2019 personal information from ATLAS, except as your duties require.',
          'Don\u2019t upload anything offensive, or anything that isn\u2019t yours to share.',
        ]}
      />
      <P>
        <strong className="text-ink">Admins:</strong> use Soldiers&rsquo; personal information only for your official
        duties, and only as much as the task needs.
      </P>

      <H>4. Losing access</H>
      <P>
        Unit admins can remove you from their unit. The ATLAS administrator can suspend or close any account that breaks
        these terms or puts other people&rsquo;s information at risk.
      </P>

      <H>5. Who owns what</H>
      <P>
        The ATLAS app, its code and its design belong to the ATLAS administrator. You may use ATLAS for unit business; you
        may not copy, change, resell or take apart the app. That permission ends if your access ends. Open-source parts
        of ATLAS are covered by their own licenses, listed under Credits. Information about you is yours: you allow ATLAS
        to store and show it as the Privacy Policy describes.
      </P>

      <H>6. No guarantees</H>
      <P>
        ATLAS is provided as is. It may have mistakes, lose information or be unavailable at times. Check anything
        important, like ETS dates, pay or drill times, against official sources. To the extent the law allows, the ATLAS
        administrator isn&rsquo;t responsible for losses from using ATLAS or from it not working.
      </P>

      <H>7. Changes</H>
      <P>
        These terms may change. If they do, the date at the top changes too, and ATLAS asks you to agree again the next
        time you open it.
      </P>

      <H>8. Contact</H>
      <P>
        Questions about these terms: <Contact />.
      </P>
    </div>
  )
}

const CREDITS: { name: string; license: string; by: string }[] = [
  { name: 'React and React DOM', license: 'MIT', by: 'Meta Platforms, Inc. and affiliates' },
  { name: 'React Router', license: 'MIT', by: 'Remix Software' },
  { name: 'Supabase JS', license: 'MIT', by: 'Supabase' },
  { name: 'pdf-lib', license: 'MIT', by: 'Andrew Dillon' },
  { name: 'Recharts', license: 'MIT', by: 'Recharts Group' },
  { name: 'dnd kit', license: 'MIT', by: 'Claudéric Demers' },
  { name: 'uqr', license: 'MIT', by: 'Anthony Fu' },
  { name: 'Oswald font', license: 'SIL Open Font License 1.1', by: 'The Oswald Project Authors' },
  { name: 'IBM Plex Sans font', license: 'SIL Open Font License 1.1', by: 'IBM Corp.' },
]

export function Credits() {
  return (
    <div>
      <P>ATLAS is built with these open-source projects. Thank you to their authors.</P>
      <div className="divide-y divide-line-soft rounded-xl border border-line bg-panel">
        {CREDITS.map((c) => (
          <div key={c.name} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <span>
              <span className="block font-semibold text-ink">{c.name}</span>
              <span className="block text-xs text-ink-muted">{c.by}</span>
            </span>
            <span className="flex-shrink-0 text-xs font-semibold text-ink-dim">{c.license}</span>
          </div>
        ))}
      </div>
      <P>
        <span className="mt-3 block text-xs text-ink-muted">
          The full license texts come with each project&rsquo;s source code.
        </span>
      </P>
    </div>
  )
}
