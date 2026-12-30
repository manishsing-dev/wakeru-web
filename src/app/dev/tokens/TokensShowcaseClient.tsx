'use client';

import React, { useState } from 'react';
import { themePresets } from '@/design-system/tokens/generated';
import { useThemeStore, THEME_PRESET_META } from '@/stores/theme.store';
import { showToast } from '@/stores/toast.store';
import { showConfirmDialog } from '@/stores/dialog.store';
import { GlobalBackground } from '@/design-system/components/GlobalBackground';
import { Container, Grid, Row, Section } from '@/design-system/components/Layout';
import { AmountDisplay, Typography } from '@/design-system/components/Typography';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Button, PrimaryButton } from '@/design-system/components/Button';
import { Badge, StatusChip } from '@/design-system/components/Badge';
import { Input, SearchBar } from '@/design-system/components/Input';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { AvatarGroup, Chip, Switch } from '@/design-system/components/Primitives';
import { BudgetRing, EmptyState, ProgressBar } from '@/design-system/components/Feedback';
import { StatCard } from '@/design-system/components/StatCard';
import { ExecutiveBalanceCard } from '@/design-system/components/ExecutiveBalanceCard';
import { SimpleBarChart, SimpleDonut } from '@/components/charts/Charts';

export function TokensShowcaseClient() {
  const preset = useThemeStore((s) => s.preset);
  const setPreset = useThemeStore((s) => s.setPreset);
  const cardStyle = useThemeStore((s) => s.cardStyle);
  const setCardStyle = useThemeStore((s) => s.setCardStyle);

  const [tab, setTab] = useState<'equal' | 'percent' | 'exact' | 'shares'>('equal');
  const [search, setSearch] = useState('');
  const [sampleSwitch, setSampleSwitch] = useState(true);

  return (
    <GlobalBackground>
      <Container wide className="py-8 space-y-8">
        <Section
          title="Wakeru Design System & Token Catalog"
          subtitle={`Live interactive audit across all ${themePresets.length} presets, components, and domain tokens (Dev Only).`}
        >
          <GlassCard variant="prominent" padding="lg">
            <Typography variant="title" className="mb-3">
              {themePresets.length} Theme Presets
            </Typography>
            <div className="flex flex-wrap gap-2 mb-4">
              {themePresets.map((p) => {
                const meta = THEME_PRESET_META[p];
                return (
                  <Chip
                    key={p}
                    label={`${meta.emoji} ${meta.name}`}
                    selected={preset === p}
                    onPress={() => void setPreset(p)}
                  />
                );
              })}
            </div>

            <Row align="center" justify="between" wrap>
              <Typography variant="bodySm" color="textSecondary">
                Card Surface Mode
              </Typography>
              <SegmentedTabs
                activeKey={cardStyle}
                onChange={(k) => void setCardStyle(k)}
                tabs={[
                  { key: 'solid', label: 'Solid' },
                  { key: 'glass', label: 'Frosted Glass' },
                  { key: 'soft', label: 'Soft' },
                  { key: 'outlined', label: 'Outlined' },
                ]}
              />
            </Row>
          </GlassCard>
        </Section>

        <Section title="Financial & Balance Primitives">
          <Grid cols={{ mobile: 1, tablet: 2, desktop: 3 }}>
            <StatCard title="Owed To You" amount={14250} currency="INR" variant="success" subtitle="+12% this month" />
            <StatCard title="Pending Settlement" amount={3400} currency="INR" variant="warning" subtitle="2 active trips" />
            <StatCard title="Group Debt" amount={1890} currency="INR" variant="danger" subtitle="Due Friday" />
          </Grid>
          <div className="mt-4">
            <ExecutiveBalanceCard netBalance={12360} totalLent={14250} totalOwed={1890} currency="INR" />
          </div>
        </Section>

        <Section title="Controls, Badges, Modals & Feedback">
          <Grid cols={{ mobile: 1, tablet: 2, desktop: 2 }}>
            <GlassCard padding="lg" className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <PrimaryButton onClick={() => showToast.success('Saved!', 'Design token action executed cleanly.')}>
                  Show Toast
                </PrimaryButton>
                <Button
                  variant="secondary"
                  onClick={() =>
                    showConfirmDialog({
                      title: 'Verify Settlement?',
                      message: 'This demonstrates the native <dialog> host queue.',
                      confirmLabel: 'Confirm',
                      cancelLabel: 'Cancel',
                    })
                  }
                >
                  Open Dialog
                </Button>
                <Button variant="outline">Outline</Button>
                <Button variant="danger">Danger</Button>
              </div>

              <div className="flex flex-wrap gap-2">
                <Badge variant="success">Verified</Badge>
                <Badge variant="warning">Pending</Badge>
                <Badge variant="danger">Disputed</Badge>
                <Badge variant="info">Planning</Badge>
                <Badge variant="gold">Pro</Badge>
                <StatusChip label="Published" variant="published" icon="check-circle" />
              </div>

              <SearchBar value={search} onChangeText={setSearch} placeholder="Search stops or guests..." />
              <Input label="Settlement Reference" placeholder="e.g. UPI-998811" />
              <Row align="center" justify="between">
                <Typography variant="bodySm">Enable auto-simplify debts</Typography>
                <Switch checked={sampleSwitch} onChange={setSampleSwitch} label="Toggle auto simplify" />
              </Row>
            </GlassCard>

            <GlassCard padding="lg" className="space-y-4">
              <SegmentedTabs
                activeKey={tab}
                onChange={setTab}
                tabs={[
                  { key: 'equal', label: 'Equal' },
                  { key: 'percent', label: 'Percent %' },
                  { key: 'exact', label: 'Exact' },
                  { key: 'shares', label: 'Shares' },
                ]}
              />
              <Row align="center" justify="between">
                <BudgetRing spent={42800} budget={65000} currency="INR" />
                <div className="flex-1 space-y-3">
                  <ProgressBar progress={0.66} label="Goa Budget" showLabel variant="accent" />
                  <ProgressBar progress={0.92} label="Food Cap" showLabel variant="danger" />
                  <AvatarGroup urls={['', '', '', '', '']} names={['A', 'S', 'R', 'P', 'K']} max={4} />
                </div>
              </Row>
              <AmountDisplay amount={99999.95} currency="INR" size="xl" showSign variant="positive" />
            </GlassCard>
          </Grid>
        </Section>

        <Section title="Charts & Empty States">
          <Grid cols={{ mobile: 1, tablet: 2, desktop: 2 }}>
            <GlassCard padding="lg">
              <SimpleBarChart
                data={[
                  { label: 'Food', value: 12400, color: 'var(--token-domain-colors-expense-category-food)' },
                  { label: 'Stay', value: 24000, color: 'var(--token-domain-colors-expense-category-stay)' },
                  { label: 'Transit', value: 6400, color: 'var(--token-domain-colors-expense-category-transport)' },
                  { label: 'Tours', value: 8900, color: 'var(--token-domain-colors-expense-category-activities)' },
                ]}
              />
            </GlassCard>
            <GlassCard padding="lg">
              <SimpleDonut
                totalLabel="Spent"
                totalValue="₹51,700"
                data={[
                  { label: 'Stay', value: 24000, percentage: 46, color: 'var(--token-domain-colors-expense-category-stay)' },
                  { label: 'Food', value: 12400, percentage: 24, color: 'var(--token-domain-colors-expense-category-food)' },
                  { label: 'Activities', value: 8900, percentage: 17, color: 'var(--token-domain-colors-expense-category-activities)' },
                  { label: 'Transport', value: 6400, percentage: 13, color: 'var(--token-domain-colors-expense-category-transport)' },
                ]}
              />
            </GlassCard>
          </Grid>
          <div className="mt-4">
            <EmptyState
              icon="plane"
              title="Ready for your next adventure"
              description="All components above are driven exclusively by Wakeru design tokens."
            />
          </div>
        </Section>
      </Container>
    </GlobalBackground>
  );
}
