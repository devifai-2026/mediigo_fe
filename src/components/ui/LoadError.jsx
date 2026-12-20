import { EmptyState } from './EmptyState.jsx';

/**
 * What a screen shows when its data failed to load: a way to try again, not
 * a blank page and not a crash. Pair with useApi's { error, refetch }:
 *
 *   if (error && !data) return <LoadError error={error} onRetry={refetch} />;
 */
export function LoadError({ error, onRetry, title = 'Couldn’t load this', className = '' }) {
  return (
    <EmptyState
      icon="info"
      title={title}
      hint={error?.message || 'Check your connection and try again.'}
      action={onRetry ? 'Try again' : undefined}
      onAction={onRetry}
      className={className}
    />
  );
}
