import { Suspense } from 'react';
import MinhasQuests from '@/components/MinhasQuests/MinhasQuests';

export const metadata = { title: 'Minhas quests' };

export default function QuestsPage() {
  // useSearchParams (filtro ?categoria=) exige Suspense na exportação estática.
  return (
    <Suspense fallback={null}>
      <MinhasQuests />
    </Suspense>
  );
}
