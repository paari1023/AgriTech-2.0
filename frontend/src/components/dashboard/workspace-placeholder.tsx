import { Icon } from '@/features/dashboard/components/icon';
import type { DashboardModule } from '@/features/dashboard/types';

/**
 * Shared empty state for workspaces whose module functionality is not
 * built yet. Intentionally carries no data, actions or claims — it simply
 * presents an unfinished workspace well, in the AgriTech design language.
 */
export function WorkspacePlaceholder({
  moduleName,
  moduleKey,
}: {
  moduleName: string;
  moduleKey?: DashboardModule;
}) {
  return (
    <section className="workspace-empty" aria-labelledby="coming-soon">
      <div className="empty-visual" aria-hidden="true">
        <span className="empty-orbit" />
        <span className="empty-icon">{moduleKey ? <Icon name={moduleKey} /> : null}</span>
        <span className="empty-dot empty-dot-a" />
        <span className="empty-dot empty-dot-b" />
      </div>
      <p className="empty-eyebrow">
        <span aria-hidden="true" />
        In preparation
      </p>
      <h2 id="coming-soon">Coming soon</h2>
      <p className="empty-copy">
        The {moduleName.toLowerCase()} workspace is being built by its module team. When it is
        ready, it will appear here — for now, there is nothing you need to do.
      </p>
    </section>
  );
}
