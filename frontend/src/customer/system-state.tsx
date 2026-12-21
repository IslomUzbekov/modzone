export function SystemSkeleton({ label }: { label: string }) {
  return <section className="system-skeleton" role="status" aria-label={label} aria-busy="true">
    <div className="system-skeleton-heading" aria-hidden="true" />
    {[1, 2, 3].map(row => <div className="system-skeleton-row" key={row} aria-hidden="true">
      <span /><span />
    </div>)}
  </section>
}
