# gcet1010-2026.2

# 🏗️ Diretrizes Gerais do Projeto — Questify

Este documento reúne as diretrizes, os atributos de qualidade, as tecnologias consideradas e as alternativas arquiteturais discutidas durante o planejamento do Questify.

O objetivo é servir como **referência compartilhada entre as squads**, facilitando o alinhamento das decisões, a organização do código e a integração das diferentes partes do sistema.
---

## 📋 1. Atributos de Qualidade

### 🥇 1. Eficiência

**Objetivo:** garantir que o sistema execute suas operações de maneira eficiente, oferecendo respostas rápidas e utilizando adequadamente os recursos disponíveis.

**Diretrizes em discussão:**
- Considerar como referência inicial a atualização dos resultados do ranking em até **500 ms** após uma alteração que afete sua classificação.
- Avaliar a complexidade dos algoritmos utilizados, observando como o tempo de execução pode crescer conforme aumenta a quantidade de dados processados.
- Realizar revisões de código considerando o desempenho da lógica de negócio e das operações executadas.
- Analisar as consultas ao PostgreSQL, buscando evitar consultas desnecessárias, processamento redundante e gargalos no acesso aos dados.
- Considerar o volume de dados, a quantidade de usuários e as condições de execução ao avaliar o desempenho.

### 🥈 2. Segurança

**Objetivo:** proteger os dados dos usuários, impedir acessos não autorizados e transmitir confiança durante a utilização do sistema.

**Diretrizes em discussão:**
- Utilizar HTTPS para proteger a comunicação entre o navegador e o servidor por meio de criptografia TLS.
- Nunca armazenar senhas em texto puro; utilizar mecanismos apropriados de hash de senhas com parâmetros seguros.
- Definir requisitos adequados para a criação e a proteção das senhas.
- Controlar o acesso às funcionalidades e aos dados conforme as permissões de cada usuário.
- Evitar a exposição desnecessária de informações de login, contato e outros dados pessoais.
- Avaliar o uso de identificadores UUID/GUID para os usuários, considerando a integração entre serviços e a identificação dos registros.

### 🥉 3. Operabilidade

**Objetivo:** permitir que os usuários compreendam e utilizem as funcionalidades do sistema de maneira simples, direta e consistente.

**Diretrizes em discussão:**
- Utilizar como referência inicial a realização das operações previstas em, no máximo, três interações ou etapas de navegação, quando aplicável.
- Manter interfaces claras, com informações e ações fáceis de localizar.
- Evitar etapas desnecessárias para concluir tarefas comuns.
- Buscar consistência entre as telas e funcionalidades desenvolvidas pelas diferentes squads.
- Avaliar a facilidade de uso a partir dos fluxos reais dos usuários.

### 🏅 4. Modificabilidade

**Objetivo:** facilitar a manutenção e a evolução do sistema, reduzindo o impacto de alterações sobre funcionalidades que não estão diretamente relacionadas à mudança.

**Diretrizes em discussão:**
- Organizar o código com responsabilidades bem definidas.
- Evitar dependências desnecessárias entre componentes.
- Adotar convenções de nomenclatura e organização que facilitem a leitura do código por diferentes integrantes.
- Favorecer a manutenção independente das partes do sistema sempre que possível.
- Avaliar padrões arquiteturais que facilitem a substituição de componentes e a evolução das regras de negócio.

### 🎖️ 5. Adaptabilidade

**Objetivo:** permitir que o Questify seja utilizado em diferentes dispositivos e contextos de acesso, mantendo uma experiência adequada ao usuário.

**Diretrizes em discussão:**
- Desenvolver uma interface web responsiva.
- Considerar os dispositivos-alvo do projeto, incluindo celulares, tablets, notebooks e computadores de mesa.
- Adaptar a apresentação do conteúdo a diferentes tamanhos de tela e resoluções.
- Manter as principais funcionalidades acessíveis nos dispositivos suportados.
- Avaliar o comportamento das interfaces em diferentes resoluções durante os testes.

## 💻 2. Diretrizes Tecnológicas

### ☕ Linguagem de programação — JavaScript

JavaScript foi definida como linguagem comum para o desenvolvimento das partes do projeto, favorecendo a familiaridade entre os integrantes e a integração do trabalho das squads.

### 🍃 Framework — NodeJS/NextJS

O NodeJS foi indicado como framework para o desenvolvimento da aplicação. O uso de suas ferramentas deverá considerar as necessidades de cada serviço e os padrões de organização adotados pelo projeto.

### 🐘 Banco de dados — PostgreSQL

O PostgreSQL foi indicado como banco de dados relacional do projeto.

Sua utilização deve considerar:
- A organização e a integridade dos dados.
- A definição adequada de tabelas, relacionamentos e restrições.
- A eficiência das consultas.
- A necessidade de transações para operações que exigem consistência.
- A segurança e o controle de acesso aos dados.

### 🌐 Front-end web — HTML, CSS e JavaScript

HTML, CSS e JavaScript compõem a base do desenvolvimento da interface web do projeto.

- **HTML:** estrutura o conteúdo das páginas.
- **CSS:** define a apresentação visual, o layout e os estilos.
- **JavaScript:** permite implementar interações e comportamentos dinâmicos.

### 🔐 HTTPS, certificados e servidores web

**HTTPS e TLS**
- HTTPS permite proteger a comunicação entre o navegador e o servidor por meio de TLS.
- Certificados TLS permitem autenticar a identidade do servidor e estabelecer a comunicação criptografada.
- A configuração deve considerar a validade e a renovação dos certificados.

**Nginx**
- Servidor web que também pode atuar como proxy reverso, encaminhando requisições aos serviços da aplicação.

**Apache HTTP Server (Apache2)**
- Servidor web que pode ser utilizado para disponibilizar conteúdo e encaminhar requisições conforme a configuração adotada.

**Certbot**
- Ferramenta que auxilia na obtenção e na renovação de certificados TLS, frequentemente utilizada para configurar HTTPS com autoridades certificadoras compatíveis.

Nginx e Apache2 são alternativas que podem cumprir funções semelhantes, embora também possam ser utilizados em conjunto em arquiteturas específicas. A escolha, assim como a utilização do Certbot e a configuração da infraestrutura, permanece sujeita à avaliação da equipe responsável.

---

## 🆔 3. Identificação de Usuários — UUID/GUID

**UUID** significa *Universally Unique Identifier*. É um padrão de identificador de 128 bits, normalmente representado por uma sequência semelhante a:

`550e8400-e29b-41d4-a716-446655440000`

**GUID** significa *Globally Unique Identifier* e é uma nomenclatura bastante utilizada no ecossistema Microsoft para identificadores desse tipo. Na prática, GUIDs são geralmente compatíveis com o formato UUID.

**Possíveis vantagens:**
- Reduzir a probabilidade de colisões entre identificadores.
- Permitir a geração de identificadores em diferentes serviços.
- Facilitar a integração entre componentes independentes.
- Evitar que identificadores sequenciais simples sejam expostos diretamente nas URLs.
---

## 🧩 4. Organização do Código e Arquitetura

### 🏗️ MVC — Model, View e Controller

MVC é um padrão de organização de software que separa responsabilidades relacionadas à interface, ao controle das solicitações e à representação dos dados.

- **Model (Modelo):** representa os dados e os conceitos utilizados pela aplicação, podendo incluir regras relacionadas ao domínio.
- **View (Visão):** apresenta informações ao usuário e permite a interação com o sistema.
- **Controller (Controlador):** recebe as solicitações e coordena o fluxo necessário para processá-las.

A separação dessas responsabilidades ajuda a manter o código organizado e facilita a compreensão das diferentes partes da aplicação.

### 🧱 MVC com Service, Repository e Model/Entities

Além dos componentes tradicionais do MVC, foi discutida uma estrutura que inclui Service e Repository. Essa organização é frequentemente descrita como uma arquitetura em camadas que utiliza MVC na camada de apresentação ou controle.

| Componente | Responsabilidade |
|---|---|
| **View** | Apresentar informações e permitir a interação do usuário. |
| **Controller** | Receber as solicitações e encaminhar o processamento. |
| **Service** | Concentrar ou coordenar as regras de negócio e as operações necessárias. |
| **Repository** | Intermediar o acesso aos dados persistidos, como consultas e gravações no banco. |
| **Model/Entities** | Representar os dados e as entidades do domínio da aplicação. |

**Exemplo genérico de funcionamento:**

1. A View permite que o usuário realize uma ação.
2. O Controller recebe a solicitação e encaminha o processamento.
3. O Service coordena a operação e aplica as regras necessárias.
4. O Repository consulta ou modifica os dados armazenados, utilizando as entidades pertinentes.
5. O resultado retorna pelas camadas até ser apresentado ao usuário.

Esse fluxo é ilustrativo. Model/Entities não representa necessariamente uma etapa sequencial depois do Repository: as entidades podem ser utilizadas por diferentes componentes durante o processamento.

## 🔍 5. Revisão de Código e Boas Práticas

**Pontos a considerar durante as revisões:**
- Clareza e organização do código.
- Separação adequada de responsabilidades.
- Complexidade dos algoritmos e crescimento do tempo de execução.
- Eficiência das consultas e operações no banco de dados.
- Existência de operações redundantes ou desnecessárias.
- Tratamento adequado de erros e situações inesperadas.
- Compatibilidade com as convenções e interfaces definidas para a integração.
- Facilidade para compreender, testar e modificar a implementação.
---

## 🤝 6. Padronização e Integração entre Squads

**Diretrizes gerais:**
- Manter consistência na linguagem de programação e nas convenções acordadas pelo grupo.
- Documentar as responsabilidades e as interfaces dos serviços.
- Definir padrões compatíveis para identificadores e estruturas de dados compartilhadas.
- Buscar clareza na organização dos diretórios, componentes e classes.
- Considerar os impactos de mudanças sobre outras partes do sistema.
- Registrar as decisões arquiteturais relevantes e atualizar a documentação quando houver mudanças.
- Avaliar as alternativas técnicas de acordo com as necessidades de cada squad, respeitando os requisitos e os padrões comuns do projeto.
---

## 🌐 Guildas — Camada de Apresentação

- `GET /api/v1/guild-categories`: lista as categorias para usuários autenticados.
- `POST /api/v1/guilds`: cria uma guilda com `{ "name", "categoryId" }` para usuários autenticados.
- `/guilds`: formulário protegido de criação de guilda.
- `/guilds/{id}`: página de confirmação da guilda criada.

A interface envia o token emitido pelo login no header `Authorization: Bearer <token>`.
As regras de negócio continuam nos Services; a interface apenas valida o formato,
apresenta erros HTTP e redireciona após a resposta `201`.

---

## Login com Google

O botão Google usa Better Auth com SQL direto pelo driver `postgres` já usado pelo
projeto. O login tradicional continua em `/api/auth/login` e `/api/auth/register`, atendido
pela mesma função catch-all que Better Auth usa; após o callback do Google,
`/api/auth/exchange` converte a sessão em token Bearer compatível com as APIs
existentes. Isso mantém o número de funções Serverless dentro do limite do plano
Hobby.

1. Copie `.env.example` para `.env.local` e preencha `BETTER_AUTH_SECRET` (segredo
   aleatório com pelo menos 32 caracteres), `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`,
   `GOOGLE_CLIENT_SECRET`, `SUPABASE_DB_URL` e `ACCESS_TOKEN_SECRET`. Gere este
   último com pelo menos 32 bytes aleatórios e não reutilize `BETTER_AUTH_SECRET`.
   Para iniciar o backend local carregando esse arquivo, use
   `node --env-file=.env backend/server.js`.
2. Configure as mesmas variáveis no ambiente de produção da Vercel. Em produção,
   `BETTER_AUTH_URL` deve ser `https://projeto-questify-alunos.vercel.app`.
3. Execute a migration
   `supabase/migrations/20261130000200_better_auth_google.sql` e depois
   `supabase/migrations/20261208000000_secure_refresh_tokens.sql` no Supabase antes
   de habilitar o fluxo.
4. Cadastre no Google Cloud Console o redirect URI
   `https://projeto-questify-alunos.vercel.app/api/auth/callback/google`.
   Para desenvolvimento local, use
   `http://localhost:3000/api/auth/callback/google`.

Arquivos `.env` e `.env.local` são ignorados pelo Git. O `GOOGLE_CLIENT_SECRET` só deve existir
em variáveis de ambiente do servidor, nunca em variáveis `NEXT_PUBLIC_*`.

### Tokens e sessão

- As senhas são armazenadas com Argon2id. Hashes PBKDF2 anteriores são atualizados
  para Argon2id após um login válido.
- `POST /api/auth/login` e `/api/auth/exchange` retornam o `accessToken` (JWT HS256,
  válido por 15 minutos) e definem o refresh token opaco em cookie HttpOnly.
- `POST /api/auth/refresh` rotaciona o refresh token, cuja validade é de 30 dias.
  Tokens são armazenados no Supabase somente como SHA-256; reutilizar um token
  revogado invalida toda a família.
- `POST /api/auth/logout` revoga a família de refresh tokens e encerra também a
  sessão Better Auth. O cookie usa `Secure`, `SameSite=Strict` e
  `Path=/api/auth`, escopo necessário para que refresh e logout recebam o cookie.
- O access token fica apenas em memória no frontend. Chamadas autenticadas incluem
  credenciais e tentam uma única renovação coordenada após HTTP 401.

---

## 🧪 7. Testes Automatizados e Manual de Execução

O projeto utiliza uma arquitetura de testes em camadas para validar tanto as regras puras de negócio quanto os fluxos completos da interface do usuário, sem depender de um banco de dados externo durante a execução local ou em CI.

### 1. Testes Unitários (Jest)
Validam regras puras de domínio e serviços de aplicação isolados (utilizando mocks para transações e repositórios):
- **`tests/unit/social/guild-policy.jest.mjs`**: Valida normalização de nomes, limites de caracteres (3 a 30), validação de IDs positivos e atribuição do papel `admin` ao criador da guilda.
- **`tests/unit/social/guild-service.jest.mjs`**: Testa a orquestração do caso de uso `createGuild` (sucesso com criação de vínculo admin, erro de usuário não autenticado, conflito de nome duplicado e categoria inexistente).
- **`tests/unit/analytics/ranking-policy.jest.mjs`**: Valida os filtros de escopo, período e limites de paginação do ranking.

**Como executar:**
```bash
npm run test:jest
```

### 2. Testes End-to-End / E2E (Playwright)
Simulam a navegação de um usuário real no frontend Next.js (em ambiente Chromium headless), interceptando requisições HTTP (`/api/**`) para validar a integração completa de telas, formulários, validações e sessão:
- **`tests/e2e/auth-e2e.spec.mjs`**:
  - **Login:** Preenche credenciais em `/login`, verifica o redirecionamento para a página inicial (`/`) e confirma que o token não é persistido no `localStorage`.
  - **Validação de Cadastro:** Impede o envio do formulário em `/register` quando a senha não atende aos critérios de segurança exigidos.
  - **Criação de Conta:** Simula o cadastro válido em `/register`, exibe a mensagem de confirmação e verifica o redirecionamento automático para `/login`.
- **`tests/e2e/guild-creation-e2e.spec.mjs`**:
  - **Criação:** Simula categorias e criação pela API, verifica o token enviado, a normalização do nome e a confirmação com categoria e papel de administrador.
  - **Validação:** Confirma que campos inválidos exibem erros e não enviam a requisição.
  - **Conflito:** Confirma que um nome já utilizado exibe a mensagem de conflito sem fechar o formulário.

**Pré-requisito (apenas na primeira execução na máquina):**
```bash
npx playwright install chromium
```

**Como executar (sobe o servidor Next.js automaticamente e roda os cenários):**
```bash
npm run test:e2e
```
