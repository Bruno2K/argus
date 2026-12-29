import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { twMerge } from 'tailwind-merge'
import { clsx } from 'clsx'
const styles = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: { default: 'btn-primary', outline: 'btn-outline', ghost: 'btn-ghost' },
      size: { default: 'h-10 px-4', icon: 'size-9 shrink-0', sm: 'h-9 px-3' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  }
)
export function Button({
  variant,
  size,
  className,
  asChild = false,
  ...props
}: ComponentProps<'button'> & VariantProps<typeof styles> & { asChild?: boolean }) {
  const Element = asChild ? Slot : 'button'
  return (
    <Element
      data-slot="button"
      className={twMerge(clsx(styles({ variant, size }), className))}
      {...props}
    />
  )
}
