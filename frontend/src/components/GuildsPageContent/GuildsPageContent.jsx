'use client';

import { useSearchParams } from 'next/navigation';
import GuildDetail from '@/components/GuildDetail/GuildDetail';
import GuildsExplorer from '@/components/GuildsExplorer/GuildsExplorer';

export default function GuildsPageContent() {
  const searchParams = useSearchParams();
  const guildId = searchParams.get('guildId');

  return guildId === null
    ? <GuildsExplorer />
    : <GuildDetail guildId={guildId} />;
}
