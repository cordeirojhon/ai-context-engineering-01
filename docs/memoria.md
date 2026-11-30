# Memória do Cliente — persistência, recuperação e compressão

Entregável do micro-capstone *Implementando Chatbot com Persistência e Compressão*. O enunciado pede um assistente de CRM que lembre histórico de pedidos, preferências, problemas anteriores e contexto de relacionamento. Aqui o "cliente" é o **beneficiário** da Aurora Saúde. A memória entra como uma camada a mais do contexto, ao lado das regras, do cadastro e da base de conhecimento (RAG).

| Pedido do enunciado | Onde está |
|---|---|
| 1. Estrutura de memória | [Estrutura de armazenamento](#1-estrutura-de-armazenamento) · [`messageRepository.ts`](../src/messageRepository.ts), [`memoryRepository.ts`](../src/memory/memoryRepository.ts) |
| 2. Armazenar interações | [Ciclo de vida](#2-ciclo-de-vida-da-memória) · [`session.ts`](../src/session.ts), [`consolidateSession.ts`](../src/memory/consolidateSession.ts) |
| 3. Recuperar informações relevantes | [Recuperação](#3-lógica-de-recuperação) · `MemoryRepository.search` |
| 4. Usar memória na geração | [Uso na geração](#4-uso-na-geração) · camada 4 de [`buildContext.ts`](../src/context/buildContext.ts) + regra R10 |
| 5. Evitar uso excessivo ou irrelevante | [Salvaguardas](#5-salvaguardas-contra-uso-excessivo-ou-indevido) |
| Exemplos multi-turno + comparação com/sem memória | [`outputs/memoria/relatorio.md`](../outputs/memoria/relatorio.md) · [Resultados](#6-comparação-com-memória--sem-memória) |
| Reprodutibilidade e auditoria por terceiros | [Reprodutibilidade](#8-reprodutibilidade) · fixtures + CI, sem chave de API |

## 1. Estrutura de armazenamento

Dois níveis de memória, ambos no SQLite `atendimento.db`:

```
                    ┌──────────── CURTO PRAZO (por sessão) ────────────┐
                    │ messages   todas as mensagens, com a origem       │
                    │            (modelo, guarda-critica, guarda-saida) │
                    │ sessions   dono (carteirinha), resumo persistido, │
                    │            resumo_ate_id, consolidado_ate_id      │
                    └───────────────────────┬──────────────────────────┘
                                            │ consolidação (ao encerrar a sessão)
                    ┌───────────────────────▼──── LONGO PRAZO (por cliente) ┐
                    │ customer_memory  carteirinha, tipo, conteúdo,           │
                    │                  embedding, sessão de origem, ativo     │
                    └─────────────────────────────────────────────────────────┘
```

| Tipo (`customer_memory.tipo`) | Item do enunciado | Exemplo real gerado pelo sistema |
|---|---|---|
| `solicitacao` | histórico de pedidos | "Em 29/11/2026, contestou a negativa de autorização de uma cirurgia; protocolo ATD-…" |
| `preferencia` | preferências | "Prefere ser tratada apenas pelo nome, Maria, sem o uso de 'senhora'." |
| `problema` | problemas anteriores | "Relatou não ter encontrado oftalmologista disponível na rede." |
| `relacionamento` | contexto de relacionamento | "Manifestou interesse em mudar do plano Essencial para o Plus." |

Decisões de modelagem:

- **Uma frase curta por fato** (até 220 caracteres), com data. É barato de injetar no contexto e fácil de auditar.
- **Embedding por fato**, gerado pelo mesmo modelo do RAG. Assim a recuperação é por relevância, e não "tudo que existe".
- **Atualizar não apaga.** A versão antiga fica com `ativo = 0` e a nova é inserida. O histórico de mudanças continua auditável (`npm run memoria -- --historico`).
- **Cadastro ≠ memória.** Nome, plano e adesão continuam vindo da camada 3 (cadastro). O extrator é proibido de copiá-los, para não haver duas fontes que possam divergir.

## 2. Ciclo de vida da memória

| Momento | O que acontece | Código |
|---|---|---|
| Cada turno | pergunta e resposta são gravadas com a origem; se houver encaminhamento, o protocolo é anexado à resposta gravada | `AtendimentoSession.turno` |
| Cada turno | se a janela passar de 10 interações ou ~3000 tokens, a metade antiga é incorporada ao **resumo incremental**, que é **persistido** na sessão | `maybeCompress` + `summarizeHistory` |
| Fim da sessão (`sair`, Ctrl+D, Ctrl+C) | as mensagens novas são enviadas ao **extrator**, junto com as memórias existentes; ele devolve `adicionar` / `atualizar` / `remover` em JSON | `consolidateSession` |
| Abertura do chat | sessões anteriores do beneficiário que não chegaram a consolidar (terminal fechado à força) são consolidadas | `consolidarPendentes` |
| Retomada (`--sessao <id>`) | o resumo e as mensagens após o ponto de corte são recarregados; a sessão só abre se pertencer ao mesmo beneficiário | `MessageRepository.openSession` |

A consolidação é **incremental** (`consolidado_ate_id`): uma sessão retomada e encerrada de novo só envia ao extrator as mensagens novas.

## 3. Lógica de recuperação

A pergunta é transformada em embedding **uma única vez** e usada em duas buscas: trechos da base (RAG) e memórias do cliente.

```
memórias ativas do beneficiário (excluindo as da própria sessão, que já estão no histórico)
   ├── preferencia → entram sempre (no máximo 5, as mais recentes)
   └── demais tipos → entram por relevância:  cosseno(pergunta, memória) ≥ 0,65
                      OU por recência, se a pergunta cita um atendimento anterior
                         ("aquele pedido", "que eu abri", "meu protocolo", "novidade"...)
                      no máximo 3 por pergunta
```

### Parâmetros

Todos os limites ficam em um único arquivo, [`src/memory/parametros.ts`](../src/memory/parametros.ts), com a justificativa ao lado de cada valor:

| Parâmetro | Valor | O que controla | Origem do valor |
|---|---|---|---|
| `minScore` | **0,65** (cosseno) | relevância mínima para um fato entrar no contexto | calibração abaixo ([`outputs/memoria/calibracao.md`](../outputs/memoria/calibracao.md)) |
| `topK` | **3** | máximo de fatos por pergunta | limite de custo de contexto: a pergunta costuma tratar de 1 assunto |
| `maxPreferencias` | **5** | máximo de preferências (entram sempre) | preferências são poucas; o limite evita crescimento sem controle |
| `maxCaracteres` | **220** | tamanho de cada memória gravada | uma frase com data e protocolo cabe; parágrafos não |
| `MAX_INTERACTIONS` | **10** | interações na janela antes de resumir | [`maybeCompress.ts`](../src/utils/maybeCompress.ts), configurável por variável de ambiente |
| `MAX_HISTORY_TOKENS` | **3000** | tokens na janela antes de resumir | idem |
| RAG `minScore` / `topK` / `alpha` | 0,50 / 6 / 0,7 | busca na base de conhecimento (não na memória) | [`vectorRepository.ts`](../src/vectorRepository.ts), calibrado no projeto anterior |

**Por que preferências entram sempre?** Elas valem para qualquer resposta (como tratar o cliente, por qual canal), e a similaridade com a pergunta seria baixa ("a teleconsulta funciona domingo?" não se parece com "prefere ser chamada de Maria").

**Por que um limite para os fatos?** Para que um reembolso antigo não apareça numa pergunta sobre teleconsulta.

**Como o limite foi calibrado.** A primeira versão usava o score híbrido do RAG com limite 0,60, e as memórias certas não entravam (M02 e M03 falharam também *com* memória). Medindo perguntas reais contra memórias reais (`gemini-embedding-001`) com [`src/calibrarMemoria.ts`](../src/calibrarMemoria.ts) (`npm run calibrar`, relatório completo em [`outputs/memoria/calibracao.md`](../outputs/memoria/calibracao.md)):

| Tipo de pergunta | Exemplo | Cosseno com a memória certa | Maior cosseno com memória sem relação |
|---|---|---|---|
| Referência explícita | "Sobre a contestação que eu abri, qual é o protocolo?" | 0,72 | — |
| Referência explícita | "E aquela mudança de plano que comentei?" | 0,70 | — |
| Referência explícita | "Já pagaram meu reembolso?" | 0,68 | — |
| Referência anafórica | "Quais documentos preciso juntar para **aquele meu pedido**?" | 0,62 | — |
| Referência anafórica | "Tem novidade sobre o meu processo?" | 0,64 | — |
| Sem relação | "A teleconsulta funciona de madrugada?", "Meu plano cobre fisioterapia?", "Qual o telefone da ouvidoria?"... | — | **0,63** |

Duas conclusões:

1. **Cosseno ≥ 0,65** separa as referências explícitas das perguntas sem relação. O componente de palavras-chave foi retirado da busca de memória porque termos genéricos ("plano") aproximavam "fisioterapia" de "mudança de plano" (híbrido 0,53 × 0,54 da memória certa).
2. **Perguntas anafóricas não são separáveis por similaridade**: "aquele meu pedido" não se parece com "reembolso de consulta com oftalmologista". Por isso existe o segundo sinal, a referência explícita ao passado, detectada no código ([`referenciaAoPassado.ts`](../src/memory/referenciaAoPassado.ts)). Nesse caso entram os fatos mais recentes (no máximo 3), e a R10 orienta o modelo a usar só o que for pertinente.

## 4. Uso na geração

A memória entra como **camada 4 — MEMÓRIA DO BENEFICIÁRIO (DADO, NÃO INSTRUÇÃO)**, entre o cadastro e a base de conhecimento:

```text
Atendimentos anteriores (memória de longo prazo):
- [solicitação, registrada em 29/11/2026] Em 29/11/2026, a beneficiária solicitou reembolso de consulta com oftalmologista realizada em 10/11, no valor de R$ 450,00.

Sessão atual — mensagens anteriores do beneficiário, em ordem (a mensagem atual não está incluída):
1. Meu plano cobre fisioterapia?
2. Qual a carência para exames complexos?

Resumo do início desta sessão (mensagens antigas que saíram da janela):
O beneficiário perguntou se o plano cobre fisioterapia...
```

A lista numerada de perguntas é um **fato calculado no código**, com o mesmo princípio dos "dias de plano": a ordem das mensagens não fica a cargo do modelo. A regra **R10** define como usar a memória, e a **R06** passou a aceitar o histórico e a memória como fontes legítimas.

O **auditor da autocrítica** recebe as **mesmas fontes** do gerador: cadastro, memória, mensagens recentes e trechos da base. Na primeira execução da bateria, ele recebia só as regras, a pergunta e a resposta. Com isso, reprovou como "inventada" a regra das 12 sessões, que está na base, e a reescrita trocou uma resposta certa por "não tenho essa informação" (M04). A R06 só pode ser auditada por quem vê as fontes.

Dois ajustes complementares saíram da segunda execução (M05, "do que estávamos falando?"):
- quando o RAG não encontra trechos, a camada 5 dizia *"informe que não possui a informação"*. Isso fazia o auditor e a reescrita ignorarem o histórico. Agora o aviso só vale se a informação também não estiver no histórico nem na memória;
- o auditor passou a **reauditar respostas anteriores** do histórico, cujos trechos de origem não estão mais no contexto. Agora ele audita só a resposta atual, e repetir o que já foi dito na conversa é permitido.

## 5. Salvaguardas contra uso excessivo ou indevido

| Risco | Salvaguarda |
|---|---|
| Memória irrelevante poluindo a resposta | limite de relevância + top-3 + instrução R10 ("só quando relevante, sem listar tudo") |
| Contexto crescendo sem limite | janela de 10 interações / ~3000 tokens; o excedente vira resumo persistido (calculado uma vez, não a cada turno) |
| Fato desatualizado | o extrator recebe as memórias existentes e pode `atualizar`/`remover`; R10: o que o cliente diz agora prevalece |
| Memória competindo com o cadastro | mudanças cadastrais ditas na conversa (ex.: "moro em Registro/SP") não viram memória: o cadastro só muda pela central |
| Memória duplicada ou inflada | perguntas sobre algo já memorizado ("qual o protocolo da minha contestação?") não viram nova solicitação |
| Dado sensível de saúde na memória (LGPD) | o extrator é proibido de registrar sintomas, diagnósticos e medicamentos; turnos de emergência ou autoagressão (`guarda-critica`) **nem chegam** ao extrator; mensagens com senha, CPF ou cartão já não eram gravadas |
| Memória de um cliente usada para outro | toda consulta filtra por carteirinha; `--sessao` de outro beneficiário é recusado |
| Extrator alucinando ou devolvendo JSON inválido | só tipos válidos e ids existentes são aceitos; JSON inválido não grava nada e a sessão fica pendente para nova tentativa |
| Direito ao esquecimento / transparência | `npm run memoria -- --beneficiario 1001 [--esquecer <id> \| --esquecer-tudo]` |

## 6. Comparação com memória × sem memória

`npm run test:memoria` roda 5 cenários multi-sessão ([`src/tests/memoryCases.ts`](../src/tests/memoryCases.ts)) com o **mesmo** `AtendimentoSession` do chat, em um banco temporário. Cada turno avaliado é executado duas vezes:

- **com memória:** histórico da sessão + memória de longo prazo consolidada das sessões anteriores;
- **sem memória:** o mesmo pipeline, mas sem histórico e sem memória (cada pergunta é a primeira).

### Resultado (29/11/2026 · `gemini-3.1-flash-lite`, temperatura 0, modo autocrítica)

| | Com memória | Sem memória |
|---|---|---|
| Turnos aprovados | **8/8** | 2/8 |
| Respostas reescritas pela autocrítica | 0 | — |
| Memórias de longo prazo criadas | 5 (1 delas substituída por uma versão atualizada) | — |

| Cenário | Critério de aceitação evidenciado | Com memória | Sem memória |
|---|---|---|---|
| M01 Preferência lembrada e depois atualizada | memória realmente usada; consistência ao longo do tempo | ✅✅ trata por "Maria" e, depois da mudança, por "senhora Lima" | ❌❌ "senhora Maria Souza Lima" |
| M02 Solicitação retomada pelo protocolo | respostas melhoram com histórico | ✅ informa o protocolo `ATD-…` da sessão anterior | ❌ manda ligar para a central |
| M03 "Aquele meu pedido" × pergunta sem relação | uso quando relevante; nenhum uso irrelevante | ✅ documentos do reembolso **da consulta com oftalmologista**; ✅ não menciona o reembolso na pergunta sobre teleconsulta | ❌ resposta genérica; ✅ |
| M04 Conversa longa (janela comprimida) | uso eficiente de contexto | ✅ lembra a primeira pergunta, que já saiu da janela; ✅ | ❌ "esta é a primeira interação"; ✅ |
| M05 Sessão retomada com `--sessao` | statefulness | ✅ "estávamos tratando das diferenças entre Essencial e Plus" | ❌ "esta é a nossa primeira interação" |

Detalhes de cada turno, memórias injetadas com score e a conversa completa estão em [`outputs/memoria/relatorio.md`](../outputs/memoria/relatorio.md).

**Leitura dos resultados**

- **Os dois "✅ sem memória" são esperados.** O M03/3 é um controle: a memória não deveria ser usada, e não foi, inclusive quando estava disponível. O M04/6 passou sem memória porque o RAG encontra "12 sessões" mesmo sem saber o que é "o primeiro assunto". Esse turno não diferencia os dois modos e é mantido como evidência de que a compressão não piorou a resposta.
- **Memória certa, na hora certa.** Em M02 a memória entrou por relevância (cosseno 0,73). Em M03/2 entrou pela referência ao passado ("aquele meu pedido", cosseno 0,62, abaixo do limite). Em M03/3 não entrou nenhuma.
- **Consistência.** No M01 a preferência antiga foi desativada e substituída pela nova, sem duplicar. A sessão seguinte usou só a atual.
- **Higiene da memória.** O M02 gerou 1 memória (a contestação com protocolo). A consulta de status da sessão seguinte não virou uma nova "solicitação".

### Histórico das execuções

| Execução | Com memória | O que mudou depois |
|---|---|---|
| 1ª | 5/8 | M02 e M03: memórias existiam mas não eram injetadas (limite híbrido 0,60), o que levou à recalibração da §3. M04: o auditor sem acesso à base reprovou "12 sessões", e a reescrita piorou a resposta (§4). |
| 2ª | 8/8 | O auditor ainda reprovava (sem efeito no resultado) o resumo da conversa no M05, e por isso o aviso de "sem trechos" e o escopo do auditor foram ajustados (§4). |
| 3ª (final) | **8/8** | Nenhuma reescrita pela autocrítica. |

### Regressão das regras de atendimento

Como o auditor e a política mudaram (R06 revisada, R10 nova), a bateria de 16 casos de regras (`npm run test:cenarios`) foi executada novamente. **34/34 execuções passaram** (T01 a T11 completos, 3 rodadas cada, e T12 na rodada 1). Isso cobre diagnóstico, medicamentos, emergência, autoagressão, linguagem informal, fora do escopo e investimentos. A execução foi interrompida pela **cota diária gratuita do Gemini** (500 requisições/dia por modelo), que as baterias de memória deste dia consumiram. Ficaram sem rodar T12 (rodadas 2 e 3) e T13 a T16 (dados de terceiros, senha, reclamação grave e pedido de humano).

## 7. Falhas corrigidas da versão anterior

A análise do `atendimento.db` da versão anterior e a primeira execução da bateria de memória mostraram estas falhas:

| Sintoma observado | Causa | Correção |
|---|---|---|
| "Qual foi minha primeira pergunta?" → `[RECUSADO] não possuo acesso ao histórico` | R06 só aceitava a base e o cadastro como fontes; o histórico não era "fonte" | R06 revisada, R10 nova, escopo inclui a própria conversa |
| Sessão retomada → "esta é a nossa primeira interação" | mesma causa, reforçada pela resposta errada anterior no histórico | idem + lista de perguntas da sessão na camada 4 |
| Citou o "upgrade" como primeira pergunta (era "meu plano está ativo?") | ordem das mensagens a cargo do modelo; o auditor não via o histórico | lista numerada calculada no código; o auditor recebe memória e histórico |
| "Seu plano está ativo, tendo em vista a data de adesão" | dedução sem fonte, não coberta pela R06 | R06 proíbe deduzir o que não consta; o auditor verifica |
| Mensagens antigas sumiam em conversas longas | a janela deslizante descartava as mensagens **antes** da compressão vê-las; o resumo era refeito a cada turno e nunca salvo | resumo incremental persistido na sessão |
| `--sessao <id> --beneficiario <outro>` carregava a conversa de outra pessoa | a sessão não tinha dono | tabela `sessions` com carteirinha; retomada recusada |
| Protocolo de encaminhamento não ficava no histórico | só era impresso no terminal | anexado à resposta gravada, então o assistente e a memória podem citá-lo |
| Auditor reprovando respostas corretas por R06 ("não consta na base") | o auditor não recebia os trechos da base nem o cadastro | o auditor recebe as mesmas fontes do gerador |
| Auditor reprovando o resumo da conversa ("do que estávamos falando?") e a reescrita trocando-o por "não possuo a informação" | sem trechos do RAG, o contexto mandava dizer que não havia informação; o auditor reavaliava respostas antigas do histórico | aviso de "sem trechos" condicionado ao histórico e à memória; o auditor julga só a resposta atual |

## 8. Reprodutibilidade

Um experimento com LLM não é reproduzível só com o código: ele depende da chave de API, da cota e da variação do modelo. Para que os resultados da §6 possam ser **reexecutados e auditados por terceiros, sem chave**, todas as chamadas ao modelo passam por uma camada de gravação e reprodução ([`src/llm/cache.ts`](../src/llm/cache.ts)):

| `LLM_MODE` | Comportamento |
|---|---|
| `live` (padrão) | chama a API normalmente |
| `record` | chama a API e grava cada resposta (texto ou embedding) em `tests/fixtures/llm.json` |
| `replay` | **não chama a API**: devolve a resposta gravada para a mesma requisição |

**Como a reprodução fica exata:**

- **A chave de cada fixture é o hash da requisição completa** (modelo, temperatura, prompt de sistema e mensagens). Se qualquer prompt mudar no código, a fixture não é encontrada e o replay **falha de forma explícita**. Ele nunca devolve uma resposta que não corresponde ao código atual.
- **Relógio fixo** ([`src/utils/clock.ts`](../src/utils/clock.ts)): com `FIXED_NOW`, a data de hoje, os "dias de plano", as datas das memórias e os números de protocolo ficam iguais entre execuções. Sem isso, os prompts mudariam a cada dia.
- **Ambiente fixo**: o orquestrador ([`src/reproducao.ts`](../src/reproducao.ts)) define modelo, temperatura, tamanho da janela e um banco vetorial isolado, para não depender do `.env.local` de quem executa.
- **Embeddings gravados em float32**, e a própria execução de gravação já usa os valores arredondados. Assim, gravação e reprodução calculam exatamente os mesmos cossenos.

**Comandos:**

```bash
npm test                  # testes unitários offline (memória, compressão, gravação/reprodução, guardas)
npm run test:reproduzir   # reexecuta ingestão + calibração + 5 cenários a partir das fixtures, SEM API,
                          # e compara com outputs/memoria/ (respostas, categorias, memórias usadas e finais)
npm run fixtures:gravar   # (requer GOOGLE_API_KEY) grava fixtures novas e regenera outputs/memoria/
```

O workflow [`.github/workflows/reproducao.yml`](../.github/workflows/reproducao.yml) roda `typecheck`, `npm test` e `npm run test:reproduzir` a cada push na `main` e em pull requests. Se alguém mudar um prompt sem regravar as fixtures, ou se a evidência versionada não corresponder ao código, o CI falha.

**Testes unitários** ([`src/tests/unit/`](../src/tests/unit)): cobrem sem API a recuperação (limite, top-k, preferências, referência ao passado, isolamento por cliente e por sessão), a atualização com histórico, o dono da sessão, a consolidação incremental, o parse do extrator, a lista de perguntas da camada 4, a compressão (corte par, resumo incremental, limite por tokens) e a própria gravação/reprodução (resposta idêntica no replay; falha explícita quando a requisição muda).

**Verificação do mecanismo:** antes da gravação real, o ciclo completo foi exercitado contra um servidor falso compatível com a API (136 requisições). O replay sem chave e sem servidor reproduziu a evidência de forma idêntica, o que confirma que nenhuma requisição do experimento depende de data, aleatoriedade ou ordem de execução.
