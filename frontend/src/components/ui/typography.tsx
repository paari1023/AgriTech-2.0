import type { HTMLAttributes, LabelHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

type HeadingTag = 'h1' | 'h2' | 'h3' | 'h4';
type HeadingSize = 'xl' | 'lg' | 'md' | 'sm';

const headingSizeClasses: Record<HeadingSize, string> = {
  xl: 'text-2xl font-bold tracking-tight text-[#093B18] sm:text-3xl',
  lg: 'text-xl font-bold tracking-tight text-[#093B18] sm:text-2xl',
  md: 'text-base font-semibold text-[#093B18] sm:text-lg',
  sm: 'text-sm font-semibold text-[#093B18]',
};

export type HeadingProps = HTMLAttributes<HTMLHeadingElement> & {
  as?: HeadingTag;
  size?: HeadingSize;
};

export function Heading({ as: Tag = 'h2', size = 'md', className, ...props }: HeadingProps) {
  return <Tag className={cn('m-0', headingSizeClasses[size], className)} {...props} />;
}

export type SubheadingProps = HTMLAttributes<HTMLParagraphElement>;

export function Subheading({ className, ...props }: SubheadingProps) {
  return (
    <p
      className={cn('m-0 text-sm text-[#4a5d4e] leading-relaxed', className)}
      {...props}
    />
  );
}

type TextVariant = 'body' | 'muted' | 'caption' | 'error';

const textVariantClasses: Record<TextVariant, string> = {
  body: 'text-sm text-[#1a241d]',
  muted: 'text-sm text-[#556358]',
  caption: 'text-xs text-[#59685d]',
  error: 'text-xs font-medium text-[#b42318]',
};

export type TextProps = HTMLAttributes<HTMLParagraphElement> & {
  variant?: TextVariant;
};

export function Text({ variant = 'body', className, ...props }: TextProps) {
  return <p className={cn('m-0', textVariantClasses[variant], className)} {...props} />;
}

export type LabelProps = LabelHTMLAttributes<HTMLLabelElement> & {
  required?: boolean;
};

export function Label({ required = false, className, children, ...props }: LabelProps) {
  return (
    <label
      className={cn('text-xs font-semibold text-[#093B18]', className)}
      {...props}
    >
      {children}
      {required ? (
        <span aria-hidden="true" className="ml-0.5 text-[#b42318]">
          *
        </span>
      ) : null}
    </label>
  );
}

export type PageHeaderProps = {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
};

export function PageHeader({ eyebrow, title, description, actions, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        {eyebrow ? (
          <p className="m-0 text-xs font-semibold uppercase tracking-wider text-[#71AC1A]">
            {eyebrow}
          </p>
        ) : null}
        <Heading as="h1" size="lg">
          {title}
        </Heading>
        {description ? <Subheading>{description}</Subheading> : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>
      ) : null}
    </header>
  );
}

export type SectionHeaderProps = {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
};

export function SectionHeader({ title, description, actions, className }: SectionHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0 space-y-0.5">
        <Heading as="h2" size="md">
          {title}
        </Heading>
        {description ? <Text variant="caption">{description}</Text> : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>
      ) : null}
    </div>
  );
}
