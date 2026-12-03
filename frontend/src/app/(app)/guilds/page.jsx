import { Suspense } from 'react';
import GuildsPageContent from '@/components/GuildsPageContent/GuildsPageContent';

export const metadata = { title: 'Guildas' };

export default function GuildsPage() {
  return (
    <Suspense fallback={<p role="status">Carregando guildas...</p>}>
      <GuildsPageContent />
    </Suspense>
  );
}
