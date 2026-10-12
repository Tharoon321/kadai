import { MODE_LABELS } from '../format'

const HINTS = {
  pickup: 'Collect it yourself. Show a 4-digit code at the shop.',
  store_delivery: 'The shop brings it. You get their number to call.',
  app_delivery: 'A Kadai partner picks it up and delivers.',
}

export default function DeliveryModePicker({ value, onChange, name = 'delivery-mode' }) {
  return (
    <fieldset className="mode-picker">
      <legend>How do you want it?</legend>
      {Object.entries(MODE_LABELS).map(([mode, label]) => (
        <label key={mode} className={`mode-option ${value === mode ? 'selected' : ''}`}>
          <input type="radio" name={name} value={mode} checked={value === mode} onChange={() => onChange(mode)} />
          <span>
            <strong>{label}</strong>
            <small>{HINTS[mode]}</small>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
