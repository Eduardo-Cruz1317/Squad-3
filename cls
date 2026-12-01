[33mcommit b5a663dd180b060b8294a864e0e59de0f4f20b7a[m[33m ([m[1;36mHEAD[m[33m -> [m[1;32mmain[m[33m)[m
Author: Eduardo-Cruz1317 <contas.ihu@outlook.com.br>
Date:   Mon Nov 30 21:44:06 2026 -0300

    Erro da tela inicial corrigido

[33mcommit 49b4be75f92f2f31f1da9faed7d09dd54d2f5e8a[m
Merge: d2ce851 13cd208
Author: Eduardo-Cruz1317 <contas.ihu@outlook.com.br>
Date:   Mon Nov 30 21:20:03 2026 -0300

    Merge completo

[33mcommit d2ce8516045277c58dda87f9cdc37f128dea8208[m
Author: Eduardo-Cruz1317 <contas.ihu@outlook.com.br>
Date:   Mon Nov 30 21:10:59 2026 -0300

    Funções de entrada e saída da guilda implementadas assim como uma nova base para manter o histórico de guildas do usuário

[33mcommit 13cd208e9570f1cdfcc11aba145cb00db1d0ec03[m
Author: Catarine <catarinecabralpires@gmail.com>
Date:   Mon Nov 30 21:01:38 2026 -0300

    front criar guilda atualizado na homepage

[33mcommit a99dc1c78695dd6cab385513b8a24cad89f8591c[m
Merge: 2bfe8de 377dc5d
Author: Eduardo-Cruz1317 <contas.ihu@outlook.com.br>
Date:   Mon Nov 30 20:35:56 2026 -0300

    Merge branch 'questifygcet-1010:main' into main

[33mcommit 2bfe8de35cf4b7af014eba05dcd75a9003b0aae2[m
Author: Catarine <catarinecabralpires@gmail.com>
Date:   Mon Nov 30 20:30:29 2026 -0300

    front visualizar guilda

[33mcommit 377dc5d01c1e76fa4f6d4e7d130e10bce428b35d[m
Merge: df6c642 219e8c3
Author: joaossr <joao53317@gmail.com>
Date:   Mon Nov 30 20:27:58 2026 -0300

    Merge pull request #24 from questifygcet-1010/feature/Squad-2
    
    Squad 2: quest só pode ser concluída depois da validação de um monitor

[33mcommit 219e8c3f54ce0a2cb763a96e5dbafa8bb982b34b[m
Author: joaosr <joao53317@gmail.com>
Date:   Mon Nov 30 20:26:23 2026 -0300

    fix(quests): quest-validacoes pela função de quests (limite de 12 funções da Vercel)
    
    A prévia do PR #24 falhou: o plano Hobby aceita no máximo 12 Serverless Functions e
    quest-validacoes seria a 13ª. A URL /api/v1/quest-validacoes continua a mesma: a
    vercel.json reescreve para /api/v1/quests?rota=validacoes e o adaptador desvia para a
    fila/decisão do monitor. Testes do desvio no adaptador HTTP.
    
    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

[33mcommit 526ef57ac0155a3d1298999c3a4e5c5dad98ba92[m
Merge: 99de680 df6c642
Author: joaosr <joao53317@gmail.com>
Date:   Mon Nov 30 20:22:54 2026 -0300

    Merge remote-tracking branch 'origin/main' into feature/Squad-2

[33mcommit 99de6800c91950d04ff2e3182642449bd564971b[m
Author: joaosr <joao53317@gmail.com>
Date:   Mon Nov 30 20:22:50 2026 -0300

    feat(quests): conclusão só depois da validação de um monitor
    
    - Toda quest nasce "aguardando" validação; o Concluir (e a API) ficam bloqueados até um
      monitor aprovar. Recusada continua bloqueada e mostra o motivo ao aluno.
    - Migração 008 (+ espelho Supabase): users.role (aluno|monitor|admin, padrão aluno) e
      quests.validated_by/validated_at/validation_note. Só acrescenta; não altera dados.
    - API /api/v1/quest-validacoes (uma função): GET fila do monitor, POST decisão
      { questId, decisao: aprovada|rejeitada, motivo }. Monitor não valida a própria quest
      nem a de guilda da qual participa; atualização condicional (só uma decisão vale).
    - Tela /validacoes (Figma "Validar comprovantes"), atalho "Validar quests (N)" em
      Minhas quests para monitores; tags Validada/Recusada no aluno e na Início.
    - Testes: 30 novos (memória) + 6 de integração no banco real; convenções atualizadas.
    
    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

[33mcommit 921a8f25cee3742f05dbbe0e37d7c27afbc700ce[m
Merge: 274c879 df6c642
Author: Eduardo-Cruz1317 <contas.ihu@outlook.com.br>
Date:   Mon Nov 30 18:44:07 2026 -0300

    Merge branch 'questifygcet-1010:main' into main

[33mcommit df6c64234d2e154b11c184509955e4dbe2beac06[m
Merge: 70a2a67 da67596
Author: questifygcet-1010 <questifygcet@gmail.com>
Date:   Mon Nov 30 16:55:53 2026 -0300

    Merge pull request #23 from matheusphh/main
    
    fix implementação do ranking

[33mcommit da6759680493a797b234002aa4fb40689e80542c[m
Author: Mateus Cardoso Rocha <maresiamts@gmail.com>
Date:   Mon Nov 30 16:54:41 2026 -0300

    fix implementação do ranking

[33mcommit 70a2a6708beaceb6b451e6b6af771d06adfd6896[m
Merge: 15720f0 52d9d35
Author: questifygcet-1010 <questifygcet@gmail.com>
Date:   Mon Nov 30 16:46:19 2026 -0300

    Merge pull request #22 from matheusphh/main
    
    implementação do ranking

[33mcommit 52d9d355beabae31a5434becbbdc1e6bc70b6426[m
Author: Mateus Cardoso Rocha <maresiamts@gmail.com>
Date:   Mon Nov 30 16:45:02 2026 -0300

    implementação do ranking

[33mcommit 15720f0d42025768a5e57d559a7dd0616e5b46b5[m
Merge: 05f506c ce086a8
Author: questifygcet-1010 <questifygcet@gmail.com>
Date:   Mon Nov 30 16:36:26 2026 -0300

    Merge pull request #21 from matheusphh/main
    
    XP e nível começam em 0

[33mcommit ce086a850ae339c68c0de62c351f411236fa8e56[m
Author: Mateus Cardoso Rocha <maresiamts@gmail.com>
Date:   Mon Nov 30 16:32:23 2026 -0300

    XP e Nivel no dashboard

[33mcommit 7dbaaeb4b8bc4c7364b853ec25d802150ac69ad7[m
Author: Mateus Cardoso Rocha <maresiamts@gmail.com>
Date:   Mon Nov 30 16:20:00 2026 -0300

    XP e Nivel no dashboard

[33mcommit 1ac77b2827facf629a751d0947927039bce7f16c[m
Author: Mateus Cardoso Rocha <maresiamts@gmail.com>
Date:   Mon Nov 30 15:44:17 2026 -0300

    fix migrations

[33mcommit 05f506cd40a747190dc6105cadaf773ef0e79bfb[m
Merge: c11ac5d 030169b
Author: joaossr <joao53317@gmail.com>
Date:   Mon Nov 30 14:40:08 2026 -0300

    Merge pull request #20 from questifygcet-1010/teste/login-figma
    
    Telas de acesso (Login, Cadastro e Recuperar senha) conforme o Figma

[33mcommit 030169b36a26638ec521bb4d8a5e1398e53c4ad8[m
Author: joaosr <joao53317@gmail.com>
Date:   Mon Nov 30 14:35:54 2026 -0300

    feat(acesso): telas de Login, Cadastro e Recuperar senha conforme o Figma
    
    - Login (frames 3:2/63:876/3:47) sem rolagem: navbar branca + cartão centralizado
    - Cadastro (55:2/55:89): foto de perfil (só prévia; a API ainda não recebe foto),
      confirmar senha e checklist de requisitos ao vivo; mesmo POST /api/auth/register
    - Recuperar senha (55:175/55:209) em /esqueci-senha: tela pronta, envio avisa que
      o serviço ainda não existe (sem API)
    - Base comum em components/auth/AuthShell + AuthScreen.module.css; remove o
      AuthCard e o auth.css antigos
    - Formulários com method="post" (envio antes da hidratação não expõe a senha na URL)
    - E2E de autenticação atualizados para as telas novas + 2 casos novos
    
    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

[33mcommit c11ac5dc96b9161ab7154b7e2d5215ce09923479[m
Merge: c987249 1691852
Author: joaossr <joao53317@gmail.com>
Date:   Mon Nov 30 13:55:48 2026 -0300

    Merge pull request #19 from questifygcet-1010/hotfix/squad2-quests-500
    
    Hotfix Squad 2: rotas de quests com 500 em produção após o PR #18

[33mcommit 169185250c9fdcc71505abab48eb333a07db416b[m
Author: joaosr <joao53317@gmail.com>
Date:   Mon Nov 30 13:54:40 2026 -0300

    fix(squad2): hotfix das rotas de quests (500 em produção após o PR #18)
    
    O merge do PR #18 juntou o "Consumidor de Eventos de Pontuação e Progresso" aos
    arquivos da Squad 2 sem resolver os conflitos: quests-route.js importava
    completeQuest duas vezes (SyntaxError, o módulo não carregava),
    quests.repository.js ficou com uma função sem fechar, quest.service.js com duas
    completeQuest e quests-http.js com dois exports.complete. Resultado:
    /api/v1/quest-categories, /quest-modelos e /quests respondendo 500.
    
    - Restaura os 4 arquivos da Squad 2 para a versão do PR #17 (f250e03).
    - Remove api/v1/quests/[id]/complete.js e api/v1/quests/history.js, que
      dependem de um quest_completions com outra estrutura e de xp_ledger -> guilds
      (tabelas que não existem no banco real).
    - Mantém o resto do PR #18 (users/me, perfil, AuthCard, services/user.js) e as
      migrations dele intactas.
    
    npm te