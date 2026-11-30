import { cn } from '@repo/ui-web/lib/utils';

import type { ReactNode } from 'react';

export const CardHeading = ({
  icon,
  iconClassName,
  title,
  description,
  trailing,
}: {
  icon: ReactNode;
  iconClassName: string;
  title: string;
  description?: ReactNode;
  trailing?: ReactNode;
}) => (
  <div className="flex flex-wrap items-start justify-between gap-3">
    <div className="flex min-w-0 items-center gap-3">
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-[14px]',
          iconClassName
        )}
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <h2 className="text-ink text-base font-semibold">{title}</h2>
        {description !== undefined ? <p className="text-ink-faint text-xs">{description}</p> : null}
      </div>
    </div>
    {trailing}
  </div>
);
