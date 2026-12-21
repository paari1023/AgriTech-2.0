import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, icon, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-[#c9d6cb] bg-[#fbfaf4] px-6 py-10 text-center',
        className,
      )}
    >
      {icon ? <div className="mb-3 text-[#4d6253]">{icon}</div> : null}
      <p className="text-sm font-semibold text-[#093B18]">{title}</p>
      {description ? <p className="mt-1 max-w-md text-xs text-[#59685d]">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
