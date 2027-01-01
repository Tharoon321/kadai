import StatusMessage from './StatusMessage'

// Something didn't load: say what, why, and offer another try.
export default function LoadError({ title, error, onRetry }) {
  return (
    <StatusMessage
      type="error"
      title={title}
      action={<button type="button" className="button" onClick={onRetry}>Try again</button>}
    >
      {error.message}
    </StatusMessage>
  )
}
