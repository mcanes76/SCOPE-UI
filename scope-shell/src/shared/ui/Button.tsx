import type { ComponentProps } from 'react';

type ButtonProps = ComponentProps<'button'> & {
  small?: boolean;
  variant?: 'primary' | 'action';
};

/** Only explicit submit buttons submit their surrounding form. */
export function Button({ type = 'button', small, variant, className, ...props }: ButtonProps) {
  const classes = ['btn', small && 'small', variant, className].filter(Boolean).join(' ');
  return <button type={type} className={classes} {...props} />;
}
