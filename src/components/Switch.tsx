interface SwitchProps {
  on: boolean
  disabled: boolean
  label: string
  onToggle: () => void
}

export function Switch({ on, disabled, label, onToggle }: SwitchProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`relative h-7 w-12 flex-shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50 ${
        on ? 'bg-accent' : 'bg-line'
      }`}
    >
      {/* left is required: without it Safari starts the knob from the
          button's center, and the slide pushes it out of the track. */}
      <span
        className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform duration-200 ${
          on ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  )
}
