'use client';

import React, { type ButtonHTMLAttributes, type CSSProperties } from 'react';
import { motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion';

export type Variant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'danger'
  | 'destructive'
  | 'glass'
  | 'gold'
  | 'gradient';

export type ButtonVariant = Variant;
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
  variant?: Variant;
  size?: ButtonSize;
  title?: string;
  loading?: boolean;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
  onPress?: () => void;
  style?: CSSProperties;
}

const VARIANT_STYLES: Record<Variant, CSSProperties> = {
  primary: {
    backgroundColor: 'var(--token-component-colors-button-primary-background)',
    color: 'var(--token-component-colors-button-primary-text)',
    border: 'var(--token-semantic-borders-default) solid transparent',
    boxShadow: 'var(--token-semantic-shadows-raised)',
  },
  secondary: {
    backgroundColor: 'var(--token-semantic-colors-surface-overlay)',
    color: 'var(--token-component-colors-button-secondary-text)',
    border: 'var(--token-semantic-borders-default) solid var(--token-semantic-colors-border-strong)',
    boxShadow: 'var(--token-semantic-shadows-card)',
  },
  outline: {
    backgroundColor: 'transparent',
    color: 'var(--token-semantic-colors-text-primary)',
    border: 'var(--token-semantic-borders-default) solid var(--token-semantic-colors-border-strong)',
  },
  ghost: {
    backgroundColor: 'transparent',
    color: 'var(--token-semantic-colors-text-secondary)',
    border: 'var(--token-semantic-borders-default) solid transparent',
  },
  danger: {
    backgroundColor: 'var(--token-component-colors-button-danger-background)',
    color: 'var(--token-component-colors-button-danger-text)',
    border: 'var(--token-semantic-borders-default) solid transparent',
    boxShadow: 'var(--token-semantic-shadows-raised)',
  },
  destructive: {
    backgroundColor: 'var(--token-component-colors-button-danger-background)',
    color: 'var(--token-component-colors-button-danger-text)',
    border: 'var(--token-semantic-borders-default) solid transparent',
    boxShadow: 'var(--token-semantic-shadows-raised)',
  },
  glass: {
    backgroundColor: 'var(--token-semantic-colors-surface-overlay)',
    color: 'var(--token-semantic-colors-text-primary)',
    border: 'var(--token-semantic-borders-default) solid var(--token-semantic-colors-border-default)',
    backdropFilter: 'blur(var(--token-semantic-effects-backdrop-blur))',
    WebkitBackdropFilter: 'blur(var(--token-semantic-effects-backdrop-blur))',
    boxShadow: 'var(--token-semantic-shadows-card)',
  },
  gold: {
    backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
    color: 'var(--token-semantic-colors-interaction-on-primary)',
    border: 'var(--token-semantic-borders-default) solid transparent',
    boxShadow: 'var(--token-semantic-shadows-raised)',
  },
  gradient: {
    backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
    color: 'var(--token-semantic-colors-interaction-on-primary)',
    border: 'var(--token-semantic-borders-default) solid transparent',
    boxShadow: 'var(--token-semantic-shadows-raised)',
  },
};

const SIZE_STYLES: Record<ButtonSize, CSSProperties> = {
  sm: {
    minHeight: 'var(--token-semantic-sizes-touch-target-min)',
    paddingInline: 'var(--token-primitive-spacing-3)',
    fontSize: 'var(--token-primitive-font-size-xs)',
    borderRadius: 'var(--token-semantic-radii-control)',
  },
  md: {
    minHeight: 'var(--token-semantic-sizes-touch-target-min)',
    paddingInline: 'var(--token-primitive-spacing-4)',
    fontSize: 'var(--token-primitive-font-size-sm)',
    borderRadius: 'var(--token-semantic-radii-control)',
  },
  lg: {
    minHeight: 'var(--token-semantic-sizes-control-lg)',
    paddingInline: 'var(--token-primitive-spacing-6)',
    fontSize: 'var(--token-primitive-font-size-base)',
    borderRadius: 'var(--token-semantic-radii-card)',
  },
};

/** A single decorative busy indicator; the button owns its accessible busy state. */
function ButtonLoadingIndicator() {
  return (
    <span
      aria-hidden="true"
      className="inline-block shrink-0 motion-safe:animate-spin rounded-full border-2 border-current border-t-transparent"
      style={{
        width: 'var(--token-semantic-sizes-icon-sm)',
        height: 'var(--token-semantic-sizes-icon-sm)',
      }}
    />
  );
}

export function Button({
  children,
  title,
  variant = 'primary',
  size = 'md',
  loading = false,
  isLoading = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  className = '',
  disabled = false,
  type = 'button',
  onClick,
  onPress,
  style,
  ...rest
}: ButtonProps) {
  const reducedMotion = useReducedMotion();
  const isBusy = Boolean(loading || isLoading);
  const isDisabled = Boolean(disabled || isBusy);

  const handleClick: ButtonHTMLAttributes<HTMLButtonElement>['onClick'] = (e) => {
    if (isDisabled) return;
    onClick?.(e);
    onPress?.();
  };

  const disabledStyle: CSSProperties = isDisabled
    ? {
        opacity: 'var(--token-semantic-opacity-disabled)',
        cursor: 'not-allowed',
        boxShadow: 'none',
      }
    : {};

  const widthStyle: CSSProperties = fullWidth ? { width: '100%' } : {};

  const motionProps: Partial<HTMLMotionProps<'button'>> = reducedMotion || isDisabled
    ? {}
    : {
        whileTap: { scale: 0.98 },
        transition: { duration: 0.12 },
      };

  return (
    <motion.button
      type={type}
      disabled={isDisabled}
      aria-busy={isBusy || undefined}
      onClick={handleClick}
      className={`inline-flex items-center justify-center gap-2 font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 transition-colors ${className}`}
      style={{
        outlineColor: 'var(--token-semantic-colors-focus-ring)',
        transitionDuration: 'var(--token-semantic-motion-duration-fast)',
        ...VARIANT_STYLES[variant],
        ...SIZE_STYLES[size],
        ...widthStyle,
        ...disabledStyle,
        ...style,
      }}
      {...motionProps}
      {...(rest as Omit<HTMLMotionProps<'button'>, 'style' | 'type' | 'disabled' | 'onClick'>)}
    >
      {isBusy ? (
        <ButtonLoadingIndicator />
      ) : (
        leftIcon
      )}
      <span>{children ?? title}</span>
      {!isBusy ? rightIcon : null}
    </motion.button>
  );
}

export function PrimaryButton(props: Omit<ButtonProps, 'variant'>) {
  return <Button variant="primary" size={props.size ?? 'lg'} {...props} />;
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
  icon: React.ReactNode;
  label: string;
  variant?: 'default' | 'ghost' | 'primary' | 'danger' | 'glass';
  size?: ButtonSize;
  loading?: boolean;
  isLoading?: boolean;
  onPress?: () => void;
  style?: CSSProperties;
}

export function IconButton({
  icon,
  label,
  variant = 'default',
  size = 'md',
  loading = false,
  isLoading = false,
  className = '',
  disabled = false,
  onClick,
  onPress,
  style,
  ...rest
}: IconButtonProps) {
  const reducedMotion = useReducedMotion();
  const isBusy = Boolean(loading || isLoading);
  const isDisabled = Boolean(disabled || isBusy);

  const iconVariantStyles: Record<NonNullable<IconButtonProps['variant']>, CSSProperties> = {
    default: {
      backgroundColor: 'var(--token-semantic-colors-surface-overlay)',
      color: 'var(--token-semantic-colors-text-primary)',
      border: 'var(--token-semantic-borders-default) solid var(--token-semantic-colors-border-default)',
    },
    glass: VARIANT_STYLES.glass,
    ghost: {
      backgroundColor: 'transparent',
      color: 'var(--token-semantic-colors-text-secondary)',
      border: 'var(--token-semantic-borders-default) solid transparent',
    },
    primary: {
      backgroundColor: 'var(--token-component-colors-button-primary-background)',
      color: 'var(--token-component-colors-button-primary-text)',
      border: 'var(--token-semantic-borders-default) solid transparent',
    },
    danger: {
      backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
      color: 'var(--token-semantic-colors-feedback-error-text)',
      border: 'var(--token-semantic-borders-default) solid var(--token-semantic-colors-feedback-error-border)',
    },
  };

  const dim =
    size === 'sm'
      ? 'var(--token-semantic-sizes-touch-target-min)'
      : size === 'lg'
        ? 'var(--token-semantic-sizes-control-lg)'
        : 'var(--token-semantic-sizes-touch-target-min)';

  return (
    <motion.button
      type="button"
      aria-label={label}
      title={label}
      disabled={isDisabled}
      aria-busy={isBusy || undefined}
      onClick={(e) => {
        if (isDisabled) return;
        onClick?.(e);
        onPress?.();
      }}
      whileTap={reducedMotion || isDisabled ? undefined : { scale: 0.94 }}
      className={`inline-flex items-center justify-center rounded-full cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${className}`}
      style={{
        width: dim,
        height: dim,
        outlineColor: 'var(--token-semantic-colors-focus-ring)',
        opacity: isDisabled ? 'var(--token-semantic-opacity-disabled)' : 'var(--token-primitive-opacity-opaque)',
        ...iconVariantStyles[variant],
        ...(isDisabled ? { cursor: 'not-allowed', boxShadow: 'none' } : {}),
        ...style,
      }}
      {...(rest as Omit<HTMLMotionProps<'button'>, 'style' | 'type' | 'disabled' | 'onClick'>)}
    >
      {isBusy ? <ButtonLoadingIndicator /> : icon}
    </motion.button>
  );
}

export default Button;
