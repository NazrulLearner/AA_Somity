/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  // Official theme helper classes (src/index.css) — always ship them,
  // even before a page uses one. See THEME.md.
  safelist: [
    'somity-page-bg',
    'somity-card',
    'somity-card-accent',
    'somity-card-accent-due',
    'somity-card-accent-advance',
    'somity-btn-primary',
  ],
  theme: {
    extend: {
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)'
      },
      colors: {
        // ===== Official Somity theme (Member Dues / Contribution Entry palette) =====
        // Values live as RGB triplets in src/index.css (--color-somity-*),
        // so opacity modifiers work: bg-somity-primary/20, ring-somity-due/30.
        // See THEME.md. Colour only — layout stays per page.
        somity: {
          bg: 'rgb(var(--color-somity-bg) / <alpha-value>)',
          card: 'rgb(var(--color-somity-card) / <alpha-value>)',
          surface: 'rgb(var(--color-somity-surface) / <alpha-value>)',
          'surface-muted': 'rgb(var(--color-somity-surface-muted) / <alpha-value>)',
          primary: {
            DEFAULT: 'rgb(var(--color-somity-primary) / <alpha-value>)',
            dark: 'rgb(var(--color-somity-primary-dark) / <alpha-value>)',
            light: 'rgb(var(--color-somity-primary-light) / <alpha-value>)',
            accent: 'rgb(var(--color-somity-primary-accent) / <alpha-value>)',
            ring: 'rgb(var(--color-somity-primary-ring) / <alpha-value>)',
            'border-hover': 'rgb(var(--color-somity-primary-border-hover) / <alpha-value>)',
            border: 'rgb(var(--color-somity-primary-border) / <alpha-value>)',
            'soft-strong': 'rgb(var(--color-somity-primary-soft-strong) / <alpha-value>)',
            soft: 'rgb(var(--color-somity-primary-soft) / <alpha-value>)'
          },
          due: {
            DEFAULT: 'rgb(var(--color-somity-due) / <alpha-value>)',
            dark: 'rgb(var(--color-somity-due-dark) / <alpha-value>)',
            deep: 'rgb(var(--color-somity-due-deep) / <alpha-value>)',
            'border-strong': 'rgb(var(--color-somity-due-border-strong) / <alpha-value>)',
            ring: 'rgb(var(--color-somity-due-ring) / <alpha-value>)',
            border: 'rgb(var(--color-somity-due-border) / <alpha-value>)',
            'soft-strong': 'rgb(var(--color-somity-due-soft-strong) / <alpha-value>)',
            soft: 'rgb(var(--color-somity-due-soft) / <alpha-value>)'
          },
          advance: {
            DEFAULT: 'rgb(var(--color-somity-advance) / <alpha-value>)',
            dark: 'rgb(var(--color-somity-advance-dark) / <alpha-value>)',
            deep: 'rgb(var(--color-somity-advance-deep) / <alpha-value>)',
            border: 'rgb(var(--color-somity-advance-border) / <alpha-value>)',
            'soft-strong': 'rgb(var(--color-somity-advance-soft-strong) / <alpha-value>)',
            soft: 'rgb(var(--color-somity-advance-soft) / <alpha-value>)'
          },
          info: {
            DEFAULT: 'rgb(var(--color-somity-info) / <alpha-value>)',
            soft: 'rgb(var(--color-somity-info-soft) / <alpha-value>)'
          },
          warning: {
            DEFAULT: 'rgb(var(--color-somity-warning) / <alpha-value>)',
            dark: 'rgb(var(--color-somity-warning-dark) / <alpha-value>)',
            text: 'rgb(var(--color-somity-warning-text) / <alpha-value>)',
            deep: 'rgb(var(--color-somity-warning-deep) / <alpha-value>)',
            'border-strong': 'rgb(var(--color-somity-warning-border-strong) / <alpha-value>)',
            border: 'rgb(var(--color-somity-warning-border) / <alpha-value>)',
            'soft-strong': 'rgb(var(--color-somity-warning-soft-strong) / <alpha-value>)',
            soft: 'rgb(var(--color-somity-warning-soft) / <alpha-value>)'
          },
          success: {
            DEFAULT: 'rgb(var(--color-somity-success) / <alpha-value>)',
            dark: 'rgb(var(--color-somity-success-dark) / <alpha-value>)',
            'border-hover': 'rgb(var(--color-somity-success-border-hover) / <alpha-value>)',
            'soft-strong': 'rgb(var(--color-somity-success-soft-strong) / <alpha-value>)',
            soft: 'rgb(var(--color-somity-success-soft) / <alpha-value>)'
          },
          text: 'rgb(var(--color-somity-text) / <alpha-value>)',
          'text-soft': 'rgb(var(--color-somity-text-soft) / <alpha-value>)',
          'text-secondary': 'rgb(var(--color-somity-text-secondary) / <alpha-value>)',
          'text-tertiary': 'rgb(var(--color-somity-text-tertiary) / <alpha-value>)',
          muted: 'rgb(var(--color-somity-muted) / <alpha-value>)',
          faint: 'rgb(var(--color-somity-faint) / <alpha-value>)',
          ink: 'rgb(var(--color-somity-text) / <alpha-value>)',
          border: 'rgb(var(--color-somity-border) / <alpha-value>)',
          'border-strong': 'rgb(var(--color-somity-border-strong) / <alpha-value>)',
          'border-soft': 'rgb(var(--color-somity-border-soft) / <alpha-value>)'
        },
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))'
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))'
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))'
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))'
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))'
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))'
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))'
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))'
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))'
        }
      },
      fontFamily: {
        heading: ['var(--font-heading)'],
        body: ['var(--font-body)'],
        display: ['var(--font-display)'],
        mono: ['var(--font-mono)']
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' }
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' }
        }
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out'
      }
    }
  },
  plugins: [require("tailwindcss-animate")],
}