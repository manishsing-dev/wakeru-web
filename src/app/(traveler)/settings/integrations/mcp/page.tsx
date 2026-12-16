import React from 'react';
import type { Metadata } from 'next';
import { McpAccessClient } from './McpAccessClient';

export const metadata: Metadata = {
  title: 'AI & MCP Access | Wakeru Settings',
  description:
    'Manage connected AI clients, trip-level MCP permissions, rule presets, expiration, and audit logs.',
};

export default function McpAccessSettingsPage() {
  return <McpAccessClient />;
}
