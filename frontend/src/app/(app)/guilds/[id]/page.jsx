import GuildDetail from '@/components/GuildDetail/GuildDetail';

// Exporta a página usada pelo servidor local para atender /guilds/<id>.
// Em produção, a Vercel redireciona esses links para a rota estática /guilds?guildId=<id>.
export function generateStaticParams() {
  return [{ id: '_' }];
}

export const metadata = { title: 'Guilda' };

export default function GuildDetailPage() {
  return <GuildDetail />;
}
