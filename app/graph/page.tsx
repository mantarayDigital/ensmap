import type { Metadata } from 'next';
import { SocialGraph } from '@/components/SocialGraph';

export const metadata: Metadata = {
  title: 'ENS Social Graph — ENSMap',
  description: 'Explore the ENS social graph — visualize connections between Ethereum Name Service identities.',
};

export default function GraphPage() {
  return (
    <main className="fixed inset-0 top-[var(--header-height)]">
      <SocialGraph />
    </main>
  );
}
