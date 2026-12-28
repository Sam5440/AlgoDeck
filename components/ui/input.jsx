import * as React from 'react';

import { cn } from '@/lib/utils';

function Input({ className, type, ...props }) {
  return (
    <input
      type={type}
      className={cn(
        'border-input bg-card shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:border-ring flex h-9 w-full rounded-[6px] border px-3 py-1 text-sm transition-colors',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
