'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { subscriptionApi } from '@/api/subscription';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { GlassCard } from '@/design-system/components/GlassCard';
import { GlobalBackground } from '@/design-system/components/GlobalBackground';
import { Typography } from '@/design-system/components/Typography';

interface FeatureHighlight {
  id: string;
  icon: AppIconName;
  title: string;
  description: string;
}

const CORE_STEPS: FeatureHighlight[] = [
  {
    id: 'plan',
    icon: 'compass',
    title: '1. Plan Trips Together',
    description:
      'Build shared multi-stop itineraries, invite friends by link or join code, and pool trip budgets cleanly.',
  },
  {
    id: 'split',
    icon: 'receipt',
    title: '2. Track & Split Fairly',
    description:
      'Divide any bill equally, by percentage, custom shares, exact amounts, or itemized tax & tip with zero rounding loss.',
  },
  {
    id: 'settle',
    icon: 'check-circle',
    title: '3. Simplify & Settle Up',
    description:
      'Turn ten circular group transfers into two direct repayments with UPI deep links and transparent settlement tracking.',
  },
];

const SHOWCASE_PILLARS: FeatureHighlight[] = [
  {
    id: 'fx',
    icon: 'globe',
    title: 'Multi-Currency Live FX',
    description:
      'Log expenses in local currencies while balances convert automatically into your trip base currency.',
  },
  {
    id: 'ocr',
    icon: 'camera',
    title: 'AI Receipt Itemizer',
    description:
      'Snap a dinner bill to extract line items, subtotal, tax, and tip before assigning items per friend.',
  },
  {
    id: 'finance',
    icon: 'pie-chart',
    title: 'Personal Finance Ledger',
    description:
      'Track personal budgets, monthly spending envelopes, lending & IOUs between trips in one place.',
  },
  {
    id: 'wrapped',
    icon: 'sparkles',
    title: 'Trip Wrapped & Story',
    description:
      'Relive top spend categories, itinerary milestones, and leaderboard superlatives when your trip concludes.',
  },
];

const FAQS = [
  {
    q: 'What is Wakeru?',
    a: 'Wakeru is a travel companion and expense-splitting operating system designed for friends, families, and group expeditions. It helps you plan itineraries, log expenses across currencies, scan receipts with AI, and see who owes whom without spreadsheet chaos.',
  },
  {
    q: 'How does expense splitting work?',
    a: 'Whenever someone pays for an expense (dinner, stays, flights, or transport), log the amount and divide it equally, by custom shares, by exact percentages, exact amounts, or item-by-item.',
  },
  {
    q: 'Can I invite friends to my trip?',
    a: 'Yes! Share a trip invite link or join code so every member sees shared expenses and net balances synchronized live.',
  },
  {
    q: 'How do settlements work?',
    a: 'Wakeru computes net balances in integer minor units and runs min-cash-flow debt simplification so your crew settles in as few transfers as possible, via UPI or direct recording.',
  },
  {
    q: 'Can I track personal expenses outside of trips?',
    a: 'Yes. Wakeru includes a personal finance ledger where you can track monthly transactions, lending/IOUs, and category budget envelopes.',
  },
  {
    q: 'Is Wakeru free?',
    a: 'Yes! Wakeru Free includes unlimited trips, friends, multi-currency expense tracking, and debt simplification. Optional Pro plans unlock AI receipt scanning and expanded reporting exports.',
  },
];

export function OnboardingClient() {
  const router = useRouter();
  const [billingCycle, setBillingCycle] = useState<'month' | 'year'>('month');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const plansQuery = useQuery({
    queryKey: ['subscription', 'plans', 'public'],
    queryFn: async () => {
      try {
        const res = await subscriptionApi.getPublicPlans();
        return Array.isArray(res.data) ? res.data : [];
      } catch {
        return [];
      }
    },
    staleTime: 60_000,
  });

  const fallbackPlans = [
    {
      key: 'free',
      name: 'Free',
      description: 'Everything required to travel and split expenses with friends.',
      price: 0,
      currency: 'INR',
      popular: false,
      features: [
        'Unlimited group trips & friends',
        'Multi-currency travel tracking',
        'Automatic debt simplification',
        'Personal finance ledger',
      ],
    },
    {
      key: 'pro',
      name: 'Pro',
      description: 'Advanced AI receipt itemization, live FX, and rich travel stats.',
      price: billingCycle === 'month' ? 399 : 319,
      currency: 'INR',
      popular: true,
      features: [
        'Everything in Free',
        'AI camera receipt scanner',
        'Trip Wrapped annual recap',
        'CSV & print ledger exports',
      ],
    },
  ];

  const publicPlans =
    plansQuery.data && plansQuery.data.length > 0
      ? plansQuery.data.map((plan) => {
          const monthlyAmount = plan.pricing?.amount ?? 0;
          const yearlyPerMonth = plan.pricing?.yearlyAmount
            ? Math.round(plan.pricing.yearlyAmount / 12)
            : monthlyAmount;
          const activeFeatures = Object.entries(plan.features || {})
            .filter(([, enabled]) => Boolean(enabled))
            .map(([key]) =>
              key
                .replace(/([A-Z])/g, ' $1')
                .replace(/[_-]/g, ' ')
                .replace(/^\w/, (c) => c.toUpperCase()),
            );

          return {
            key: plan.key || plan.id || plan.name,
            name: plan.name,
            description: plan.description || 'Group expense & travel suite',
            price: billingCycle === 'year' ? yearlyPerMonth : monthlyAmount,
            currency: plan.pricing?.currency || 'INR',
            popular:
              plan.key === 'pro' || plan.name.toLowerCase().includes('pro'),
            features:
              activeFeatures.length > 0
                ? activeFeatures
                : ['Unlimited group trips', 'Debt simplification'],
          };
        })
      : fallbackPlans;

  return (
    <GlobalBackground>
      <div className="min-h-screen flex flex-col">
        {/* Sticky Navigation Bar */}
        <header
          className="sticky top-0 z-20 border-b backdrop-blur-md"
          style={{
            backgroundColor: 'var(--token-semantic-colors-surface-glass)',
            borderColor: 'var(--token-semantic-colors-border-default)',
          }}
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <Link href="/onboarding" className="inline-flex items-center gap-2.5">
              <div
                className="inline-flex items-center justify-center rounded-xl p-2"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
                  color: 'var(--token-semantic-colors-interaction-on-primary)',
                }}
              >
                <AppIcon name="plane" size={18} />
              </div>
              <span
                className="text-lg font-extrabold tracking-tight"
                style={{
                  fontFamily: 'var(--token-semantic-typography-display-family)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                WAKERU
              </span>
            </Link>

            <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
              <a
                href="#how-it-works"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                How It Works
              </a>
              <a
                href="#features"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                Features
              </a>
              <a
                href="#pricing"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                Pricing
              </a>
              <a
                href="#faq"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                FAQ
              </a>
            </nav>

            <div className="flex items-center gap-2.5">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push('/login')}
              >
                Log In
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => router.push('/register')}
              >
                Get Started
              </Button>
            </div>
          </div>
        </header>

        <main className="flex-1">
          {/* Hero Section */}
          <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-6">
              <Badge variant="secondary" label="TRAVEL TOGETHER. SPLIT SMARTER." />

              <Typography variant="display" weight="extrabold" color="textPrimary" as="h1">
                Travel together.{' '}
                <span style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}>
                  Split everything.
                </span>
              </Typography>

              <Typography variant="subtitle" color="textSecondary" weight="normal">
                Plan trips, track shared expenses, see who owes whom, and settle up without the spreadsheet chaos.
              </Typography>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => router.push('/login')}
                  rightIcon={<AppIcon name="arrow-right" size={18} />}
                >
                  Start a Group Trip
                </Button>
                <a href="#how-it-works">
                  <Button variant="outline" size="lg">
                    See How It Works
                  </Button>
                </a>
              </div>
            </div>

            <div className="lg:col-span-5">
              <GlassCard padding="xl" variant="prominent" className="space-y-4">
                <div className="flex items-center justify-between">
                  <Typography variant="caption" weight="bold" color="textTertiary">
                    LIVE SETTLEMENT EXAMPLE
                  </Typography>
                  <Badge variant="success" label="Simplified" />
                </div>

                <Typography variant="h3" weight="bold" color="textPrimary">
                  Manali Winter Escape
                </Typography>

                <div className="space-y-2.5">
                  {[
                    { from: 'Rahul', to: 'Manish', amount: '₹2,450' },
                    { from: 'Nehal', to: 'Manish', amount: '₹1,120' },
                  ].map((item) => (
                    <div
                      key={`${item.from}-${item.to}`}
                      className="flex items-center justify-between rounded-xl border px-3.5 py-2.5"
                      style={{
                        backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                        borderColor: 'var(--token-semantic-colors-border-default)',
                      }}
                    >
                      <Typography variant="bodySm" color="textPrimary">
                        <span className="font-semibold">{item.from}</span> pays{' '}
                        <span className="font-semibold">{item.to}</span>
                      </Typography>
                      <Typography variant="bodySm" weight="bold" color="success">
                        {item.amount}
                      </Typography>
                    </div>
                  ))}
                </div>
              </GlassCard>
            </div>
          </section>

          {/* How It Works */}
          <section id="how-it-works" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-8">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <Typography variant="overline" weight="bold" color="primary" align="center">
                HOW WAKERU WORKS
              </Typography>
              <Typography variant="h2" weight="bold" color="textPrimary" align="center">
                Less calculating. More travelling.
              </Typography>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {CORE_STEPS.map((step) => (
                <GlassCard key={step.id} padding="lg" className="space-y-3">
                  <div
                    className="inline-flex items-center justify-center rounded-xl p-2.5"
                    style={{
                      backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                      color: 'var(--token-semantic-colors-interaction-primary-default)',
                    }}
                  >
                    <AppIcon name={step.icon} size={22} />
                  </div>
                  <Typography variant="title" weight="bold" color="textPrimary">
                    {step.title}
                  </Typography>
                  <Typography variant="bodySm" color="textSecondary">
                    {step.description}
                  </Typography>
                </GlassCard>
              ))}
            </div>
          </section>

          {/* Feature Pillars */}
          <section id="features" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-8">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <Typography variant="overline" weight="bold" color="primary" align="center">
                COMPLETE TRAVEL OS
              </Typography>
              <Typography variant="h2" weight="bold" color="textPrimary" align="center">
                Built for every currency, receipt, and budget
              </Typography>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {SHOWCASE_PILLARS.map((pillar) => (
                <Card key={pillar.id} variant="outlined" padding="lg" className="space-y-3">
                  <div
                    className="inline-flex items-center justify-center rounded-xl p-2.5"
                    style={{
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      color: 'var(--token-semantic-colors-interaction-primary-default)',
                    }}
                  >
                    <AppIcon name={pillar.icon} size={20} />
                  </div>
                  <Typography variant="subtitle" weight="bold" color="textPrimary">
                    {pillar.title}
                  </Typography>
                  <Typography variant="bodySm" color="textSecondary">
                    {pillar.description}
                  </Typography>
                </Card>
              ))}
            </div>
          </section>

          {/* Transparent Pricing */}
          <section id="pricing" className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
            <div className="text-center max-w-2xl mx-auto space-y-3">
              <Typography variant="overline" weight="bold" color="primary" align="center">
                TRANSPARENT MEMBERSHIP
              </Typography>
              <Typography variant="h2" weight="bold" color="textPrimary" align="center">
                Simple pricing for every crew.
              </Typography>
              <Typography variant="bodySm" color="textSecondary" align="center">
                Start 100% free with your entire group. Upgrade to Pro whenever you want automated AI receipt scanning and advanced analytics.
              </Typography>

              <div className="inline-flex rounded-xl border p-1 gap-1" style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}>
                <Button
                  size="sm"
                  variant={billingCycle === 'month' ? 'primary' : 'ghost'}
                  onClick={() => setBillingCycle('month')}
                >
                  Monthly
                </Button>
                <Button
                  size="sm"
                  variant={billingCycle === 'year' ? 'primary' : 'ghost'}
                  onClick={() => setBillingCycle('year')}
                >
                  Annual (Save 20%)
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {publicPlans.map((plan) => (
                <GlassCard key={plan.key} padding="xl" className="space-y-5">
                  <div className="flex items-center justify-between gap-2">
                    <Typography variant="h3" weight="bold" color="textPrimary">
                      {plan.name}
                    </Typography>
                    {plan.popular ? <Badge variant="verified" label="Most Popular" /> : null}
                  </div>

                  <Typography variant="bodySm" color="textSecondary">
                    {plan.description}
                  </Typography>

                  <div className="flex items-baseline gap-1">
                    <Typography variant="h1" weight="extrabold" color="textPrimary">
                      {plan.price === 0 ? 'Free' : `₹${plan.price}`}
                    </Typography>
                    {plan.price > 0 ? (
                      <Typography variant="caption" color="textSecondary">
                        / month
                      </Typography>
                    ) : null}
                  </div>

                  <ul className="space-y-2.5">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-center gap-2.5 text-sm">
                        <AppIcon
                          name="check"
                          size={16}
                          color="var(--token-semantic-colors-feedback-success)"
                        />
                        <Typography variant="bodySm" color="textPrimary">
                          {feat}
                        </Typography>
                      </li>
                    ))}
                  </ul>

                  <Button
                    variant={plan.popular ? 'primary' : 'outline'}
                    size="lg"
                    fullWidth
                    onClick={() => router.push('/register')}
                  >
                    {plan.price === 0 ? 'Get Started Free' : 'Continue with Pro'}
                  </Button>
                </GlassCard>
              ))}
            </div>
          </section>

          {/* FAQ Accordion */}
          <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-6">
            <div className="text-center space-y-2">
              <Typography variant="overline" weight="bold" color="primary" align="center">
                FREQUENTLY ASKED QUESTIONS
              </Typography>
              <Typography variant="h2" weight="bold" color="textPrimary" align="center">
                Everything you need to know.
              </Typography>
            </div>

            <div className="space-y-3">
              {FAQS.map((faq, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <Card key={faq.q} variant="outlined" padding="md">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <Typography variant="subtitle" weight="semibold" color="textPrimary">
                        {faq.q}
                      </Typography>
                      <AppIcon
                        name={isOpen ? 'chevron-up' : 'chevron-down'}
                        size={18}
                        color="var(--token-semantic-colors-text-secondary)"
                      />
                    </button>
                    {isOpen ? (
                      <div className="pt-3">
                        <Typography variant="bodySm" color="textSecondary">
                          {faq.a}
                        </Typography>
                      </div>
                    ) : null}
                  </Card>
                );
              })}
            </div>
          </section>
        </main>

        {/* Footer */}
        <footer
          className="border-t py-8 px-4 sm:px-6"
          style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}
        >
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
            <Typography variant="caption" color="textTertiary">
              Wakeru — Travel Together. Split Smarter.
            </Typography>
            <div className="flex items-center gap-4 text-xs font-medium">
              <Link href="/login" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                Sign In
              </Link>
              <Link href="/register" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                Create Account
              </Link>
              <Link href="/forgot-password" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                Password Reset
              </Link>
            </div>
          </div>
        </footer>
      </div>
    </GlobalBackground>
  );
}
