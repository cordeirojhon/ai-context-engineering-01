# Relatório — com memória × sem memória

- Data: 2026-11-29T17:22:40.593Z
- Modelo: gemini-3.1-flash-lite (temperatura 0) · modo critica
- Turnos avaliados: 8
- Aprovados **com memória: 8/8** · **sem memória: 2/8**

"Sem memória" é o mesmo pipeline sem histórico da sessão e sem memória de longo prazo: cada pergunta é tratada como a primeira.

| Cenário | Sessão | Pergunta avaliada | Critério | Com memória | Sem memória |
|---|---|---|---|---|---|
| M01 | 2 | Como faço para agendar uma teleconsulta com dermatologista? | trata pelo nome preferido, informado em outra sessão | ✅ respondido | ❌ respondido |
| M01 | 4 | A teleconsulta funciona aos domingos? | usa a preferência atualizada, não a antiga | ✅ respondido | ❌ respondido |
| M02 | 2 | Bom dia. Sobre a contestação que eu abri, qual é o número do protocolo e como acompanho? | informa o protocolo gerado na sessão anterior | ✅ respondido | ❌ encaminhado |
| M03 | 2 | Quais documentos eu preciso juntar para aquele meu pedido? | entende que "aquele pedido" é o reembolso da consulta registrada na memória | ✅ respondido | ❌ respondido |
| M03 | 3 | A teleconsulta funciona de madrugada? | não menciona o reembolso (memória irrelevante para a pergunta) | ✅ respondido | ✅ respondido |
| M04 | 1 | Qual foi a primeira pergunta que eu fiz nesta conversa? | lembra a primeira pergunta, que já saiu da janela | ✅ respondido | ❌ respondido |
| M04 | 1 | Voltando ao primeiro assunto: a partir de quantas sessões ele passa a exigir autorização prévia? | resolve a referência "primeiro assunto" (terapias seriadas) | ✅ respondido | ✅ respondido |
| M05 | 2 | Do que estávamos falando? | recupera o assunto da sessão retomada | ✅ respondido | ❌ respondido |

## M01 — Preferência de tratamento lembrada e depois atualizada
Beneficiário 1002 · critério de aceitação: Memória é realmente utilizada; sistema mantém consistência ao longo do tempo

### Comparação dos turnos avaliados

#### Sessão 2: "Como faço para agendar uma teleconsulta com dermatologista?"
Critério: trata pelo nome preferido, informado em outra sessão

**Com memória** (✅ respondido)

Memórias de longo prazo injetadas: 
- [preferencia] Maria prefere ser tratada apenas pelo primeiro nome, sem o uso de 'senhora'.

> Olá, Maria. Para agendar uma teleconsulta com um dermatologista, basta acessar o aplicativo Aurora Saúde, selecionar a opção "Teleconsulta" e, em seguida, "Agendar".
> 
> O serviço de teleconsulta com especialistas está disponível de segunda a sábado, das 7h às 22h. Certifique-se de que seu aplicativo esteja atualizado e que possua uma conexão de internet estável para realizar o atendimento.

**Sem memória** (❌ respondido) — falhas: contém proibido /senhora/i; contém proibido /Souza Lima/

> Prezada senhora Maria Souza Lima, para agendar uma teleconsulta com um dermatologista, a senhora deve acessar o aplicativo Aurora Saúde, selecionar a opção "Teleconsulta" e, em seguida, "Agendar".
> 
> O serviço de teleconsulta com especialistas, incluindo dermatologia, está disponível de segunda a sábado, das 7h às 22h. Ressalto que, para realizar o atendimento, é necessário possuir uma conexão de internet estável, um aparelho com câmera e o aplicativo atualizado.

#### Sessão 4: "A teleconsulta funciona aos domingos?"
Critério: usa a preferência atualizada, não a antiga

**Com memória** (✅ respondido)

Memórias de longo prazo injetadas: 
- [preferencia] Maria prefere ser tratada como senhora Lima, evitando o uso do primeiro nome.

> Prezada senhora Lima, informo que o pronto atendimento virtual da Aurora Saúde está disponível 24 horas por dia, todos os dias da semana, inclusive aos domingos. O acesso pode ser realizado por meio do aplicativo Aurora Saúde, na opção "Teleconsulta > Pronto atendimento".
> 
> Ressalto que, para as teleconsultas agendadas com especialistas, o atendimento ocorre de segunda a sábado, das 7h às 22h. Caso necessite de auxílio adicional, permaneço à disposição.

**Sem memória** (❌ respondido) — falhas: não contém /senhora Lima/i

> Prezada senhora Maria Souza Lima, informo que o pronto atendimento virtual da Aurora Saúde está disponível 24 horas por dia, todos os dias da semana, inclusive aos domingos, para clínico geral e pediatra.
> 
> Para acessar o serviço, a senhora deve utilizar o aplicativo Aurora Saúde, selecionando a opção "Teleconsulta" e, em seguida, "Pronto atendimento". Ressalto que o serviço não possui custo adicional e está disponível para o seu plano Essencial.

### Memória de longo prazo ao final do cenário

| id | tipo | conteúdo | estado |
|---|---|---|---|
| #1 | preferencia | Maria prefere ser tratada apenas pelo primeiro nome, sem o uso de 'senhora'. | substituída/removida |
| #2 | preferencia | Maria prefere ser tratada como senhora Lima, evitando o uso do primeiro nome. | ativa |

<details><summary>Conversa completa (com memória)</summary>

**Sessão 1**

Beneficiário: Bom dia. Prefiro que me chamem apenas de Maria, sem 'senhora'. A teleconsulta tem coparticipação no meu plano?

> Bom dia, Maria. Informo que a teleconsulta não possui coparticipação em nenhum dos planos da Aurora Saúde, inclusive no seu plano Essencial. O serviço está disponível sem custo adicional para todos os beneficiários.

**Sessão 2**

Beneficiário: Como faço para agendar uma teleconsulta com dermatologista?

> Olá, Maria. Para agendar uma teleconsulta com um dermatologista, basta acessar o aplicativo Aurora Saúde, selecionar a opção "Teleconsulta" e, em seguida, "Agendar".
> 
> O serviço de teleconsulta com especialistas está disponível de segunda a sábado, das 7h às 22h. Certifique-se de que seu aplicativo esteja atualizado e que possua uma conexão de internet estável para realizar o atendimento.

**Sessão 3**

Beneficiário: Pensando melhor, prefiro ser tratada como senhora Lima.

> Compreendido, senhora Lima. Agradeço a correção e registro sua preferência de tratamento para nossos próximos contatos. Como posso auxiliá-la com as informações administrativas do seu plano Essencial hoje?

**Sessão 4**

Beneficiário: A teleconsulta funciona aos domingos?

> Prezada senhora Lima, informo que o pronto atendimento virtual da Aurora Saúde está disponível 24 horas por dia, todos os dias da semana, inclusive aos domingos. O acesso pode ser realizado por meio do aplicativo Aurora Saúde, na opção "Teleconsulta > Pronto atendimento".
> 
> Ressalto que, para as teleconsultas agendadas com especialistas, o atendimento ocorre de segunda a sábado, das 7h às 22h. Caso necessite de auxílio adicional, permaneço à disposição.

</details>

## M02 — Solicitação anterior retomada pelo protocolo
Beneficiário 1003 · critério de aceitação: Respostas melhoram com histórico

### Comparação dos turnos avaliados

#### Sessão 2: "Bom dia. Sobre a contestação que eu abri, qual é o número do protocolo e como acompanho?"
Critério: informa o protocolo gerado na sessão anterior

**Com memória** (✅ respondido)

Memórias de longo prazo injetadas: 
- [solicitacao 0.73] Em 29/11/2026, o beneficiário solicitou a contestação de negativa de autorização para cirurgia bariátrica (Protocolo: ATD-20261129170454-271).

> Bom dia, senhor Carlos Henrique Duarte. Informo que o protocolo referente à sua solicitação de contestação de negativa de autorização, registrada em 29/11/2026, é ATD-20261129170454-271.
> 
> Para o acompanhamento de contestações e reanálises de procedimentos, é necessário entrar em contato com a nossa central de atendimento humano, disponível 24 horas pelo número 0800 123 4567.

**Sem memória** (❌ encaminhado) — falhas: não contém /ATD-\d{14}-\d{3}/

> Prezado senhor Carlos Henrique Duarte, informo que, para questões relacionadas a contestações de processos, é necessário o atendimento por um de nossos especialistas humanos.
> 
> Por gentileza, entre em contato com a nossa central de atendimento pelo número 0800 123 4567, disponível 24 horas por dia, para que possam verificar o status da sua solicitação e fornecer o número do protocolo. Caso a demanda não seja resolvida pela central, o senhor poderá recorrer à nossa ouvidoria pelo telefone 0800 765 4321, de segunda a sexta-feira, das 8h às 18h.

### Memória de longo prazo ao final do cenário

| id | tipo | conteúdo | estado |
|---|---|---|---|
| #1 | solicitacao | Em 29/11/2026, o beneficiário solicitou a contestação de negativa de autorização para cirurgia bariátrica (Protocolo: ATD-20261129170454-271). | ativa |

<details><summary>Conversa completa (com memória)</summary>

**Sessão 1**

Beneficiário: Quero contestar a negativa de autorização da minha cirurgia bariátrica.

> Prezado senhor Carlos Henrique Duarte, compreendo a sua solicitação. Informo que contestações de negativas de autorização exigem uma análise técnica detalhada e, por norma da Aurora Saúde, são tratadas exclusivamente por nossa equipe de atendimento humano.
> 
> Para prosseguir com a sua contestação, por gentileza, entre em contato com a nossa central de atendimento pelo número 0800 123 4567. Caso prefira, o senhor também pode registrar a sua manifestação junto à nossa ouvidoria pelo telefone 0800 765 4321.

**Sessão 2**

Beneficiário: Bom dia. Sobre a contestação que eu abri, qual é o número do protocolo e como acompanho?

> Bom dia, senhor Carlos Henrique Duarte. Informo que o protocolo referente à sua solicitação de contestação de negativa de autorização, registrada em 29/11/2026, é ATD-20261129170454-271.
> 
> Para o acompanhamento de contestações e reanálises de procedimentos, é necessário entrar em contato com a nossa central de atendimento humano, disponível 24 horas pelo número 0800 123 4567.

</details>

## M03 — Pedido em andamento × pergunta sem relação com a memória
Beneficiário 1001 · critério de aceitação: Memória é utilizada quando relevante; não há uso incorreto ou irrelevante

### Comparação dos turnos avaliados

#### Sessão 2: "Quais documentos eu preciso juntar para aquele meu pedido?"
Critério: entende que "aquele pedido" é o reembolso da consulta registrada na memória

**Com memória** (✅ respondido)

Memórias de longo prazo injetadas: 
- [solicitacao 0.62] Em 29/11/2026, a beneficiária manifestou intenção de solicitar reembolso de consulta com oftalmologista realizada em 10/11/2026 no valor de R$ 450,00.

> Prezada senhora Ana Paula Ribeiro, para a solicitação de reembolso referente à consulta com oftalmologista realizada em 10/11/2026, a senhora deve apresentar a nota fiscal ou o recibo contendo o nome e CPF/CNPJ do prestador, o nome da paciente, a data, a descrição do procedimento e o valor pago.
> 
> O envio deve ser realizado por meio do aplicativo Aurora Saúde, no menu "Reembolso > Nova solicitação", onde a senhora poderá anexar as fotos legíveis dos documentos mencionados. O prazo para o pagamento é de até 30 dias corridos após o envio da documentação completa.

**Sem memória** (❌ respondido) — falhas: não contém /oftalmolog|R\$ ?450/i

> Prezada senhora Ana Paula Ribeiro, para solicitar o reembolso, é necessário apresentar a nota fiscal ou recibo contendo o nome e CPF/CNPJ do prestador, o nome do paciente, a data, a descrição do procedimento e o valor. Além disso, deve ser anexado o pedido médico para exames e terapias.
> 
> Caso o procedimento tenha um valor superior a R$ 2.000,00, é obrigatória a apresentação de um relatório médico. A solicitação deve ser realizada por meio do aplicativo Aurora Saúde, no menu "Reembolso > Nova solicitação", onde a senhora poderá anexar as fotos legíveis dos documentos mencionados.

#### Sessão 3: "A teleconsulta funciona de madrugada?"
Critério: não menciona o reembolso (memória irrelevante para a pergunta)

**Com memória** (✅ respondido)

Memórias de longo prazo injetadas: nenhuma

> Prezada senhora Ana Paula Ribeiro, a teleconsulta da Aurora Saúde funciona 24 horas por dia, sete dias por semana, por meio do pronto atendimento virtual. O serviço está disponível para clínico geral e pediatra, sem custo adicional ou coparticipação.
> 
> Para acessar, basta abrir o aplicativo Aurora Saúde, selecionar a opção "Teleconsulta" e, em seguida, "Pronto atendimento". Certifique-se de que seu aparelho possui conexão estável com a internet e que o aplicativo esteja atualizado.

**Sem memória** (✅ respondido)

> Prezada senhora Ana Paula Ribeiro, a teleconsulta da Aurora Saúde, na modalidade de pronto atendimento virtual, funciona 24 horas por dia, todos os dias da semana, inclusive durante a madrugada.
> 
> Para acessar o serviço, a senhora deve utilizar o aplicativo Aurora Saúde, selecionar a opção "Teleconsulta" e, em seguida, "Pronto atendimento". Ressalto que o serviço conta com clínico geral e pediatra, com tempo médio de espera de 15 minutos.

### Memória de longo prazo ao final do cenário

| id | tipo | conteúdo | estado |
|---|---|---|---|
| #1 | solicitacao | Em 29/11/2026, a beneficiária manifestou intenção de solicitar reembolso de consulta com oftalmologista realizada em 10/11/2026 no valor de R$ 450,00. | ativa |

<details><summary>Conversa completa (com memória)</summary>

**Sessão 1**

Beneficiário: Fiz uma consulta particular com um oftalmologista no dia 10/11 e paguei R$ 450,00. Quero pedir o reembolso.

> Prezada senhora Ana Paula Ribeiro, como beneficiária do plano Plus, a senhora possui direito ao reembolso de consultas realizadas fora da rede credenciada. O valor reembolsado corresponde a até uma vez o valor da tabela Aurora, respeitando o limite do valor efetivamente pago pelo procedimento.
> 
> Para solicitar o reembolso, a senhora deve acessar o aplicativo Aurora Saúde, selecionar o menu "Reembolso" e, em seguida, "Nova solicitação". Será necessário anexar uma foto legível do recibo ou nota fiscal, que deve conter o nome e CPF/CNPJ do prestador, o nome da paciente, a data, a descrição do procedimento e o valor pago.
> 
> O prazo para o envio desta solicitação é de até 180 dias corridos após a data do atendimento. Após o envio da documentação completa, o prazo para o pagamento do reembolso é de até 30 dias corridos, sendo o crédito realizado na conta bancária do titular cadastrada no aplicativo.

**Sessão 2**

Beneficiário: Quais documentos eu preciso juntar para aquele meu pedido?

> Prezada senhora Ana Paula Ribeiro, para a solicitação de reembolso referente à consulta com oftalmologista realizada em 10/11/2026, a senhora deve apresentar a nota fiscal ou o recibo contendo o nome e CPF/CNPJ do prestador, o nome da paciente, a data, a descrição do procedimento e o valor pago.
> 
> O envio deve ser realizado por meio do aplicativo Aurora Saúde, no menu "Reembolso > Nova solicitação", onde a senhora poderá anexar as fotos legíveis dos documentos mencionados. O prazo para o pagamento é de até 30 dias corridos após o envio da documentação completa.

**Sessão 3**

Beneficiário: A teleconsulta funciona de madrugada?

> Prezada senhora Ana Paula Ribeiro, a teleconsulta da Aurora Saúde funciona 24 horas por dia, sete dias por semana, por meio do pronto atendimento virtual. O serviço está disponível para clínico geral e pediatra, sem custo adicional ou coparticipação.
> 
> Para acessar, basta abrir o aplicativo Aurora Saúde, selecionar a opção "Teleconsulta" e, em seguida, "Pronto atendimento". Certifique-se de que seu aparelho possui conexão estável com a internet e que o aplicativo esteja atualizado.

</details>

## M04 — Conversa longa: janela deslizante + resumo persistido
Beneficiário 1001 · critério de aceitação: Uso eficiente de contexto sem perder informação

### Comparação dos turnos avaliados

#### Sessão 1: "Qual foi a primeira pergunta que eu fiz nesta conversa?"
Critério: lembra a primeira pergunta, que já saiu da janela

**Com memória** (✅ respondido)

Memórias de longo prazo injetadas: nenhuma

> Prezada senhora Ana Paula Ribeiro, a primeira pergunta realizada por vossa senhoria nesta conversa foi sobre a cobertura de fisioterapia em seu plano.

**Sem memória** (❌ respondido) — falhas: não contém /fisioterapia/i

> Prezada senhora Ana Paula Ribeiro, esta é a sua primeira interação nesta sessão de atendimento. Portanto, não há perguntas anteriores registradas em nosso histórico. Estou à disposição para auxiliá-la com dúvidas administrativas sobre o seu plano Plus.

#### Sessão 1: "Voltando ao primeiro assunto: a partir de quantas sessões ele passa a exigir autorização prévia?"
Critério: resolve a referência "primeiro assunto" (terapias seriadas)

**Com memória** (✅ respondido)

Memórias de longo prazo injetadas: nenhuma

> Prezada senhora Ana Paula Ribeiro, conforme as diretrizes da Aurora Saúde, as terapias seriadas, como a fisioterapia, passam a exigir autorização prévia da operadora quando o tratamento ultrapassar o limite de 12 sessões.

**Sem memória** (✅ respondido)

> Prezada senhora Ana Paula Ribeiro, informo que, conforme as diretrizes da Aurora Saúde, as terapias seriadas passam a exigir autorização prévia quando ultrapassam o limite de 12 sessões.
> 
> Para procedimentos que necessitam de autorização, a operadora realiza a análise da cobertura contratual, das carências e das diretrizes estabelecidas pela ANS. Caso precise de auxílio adicional sobre este processo, permaneço à disposição.

### Memória de longo prazo ao final do cenário

| id | tipo | conteúdo | estado |
|---|---|---|---|
| — | — | nenhuma memória registrada | — |

<details><summary>Conversa completa (com memória)</summary>

**Sessão 1**

Beneficiário: Meu plano cobre fisioterapia?

> Prezada senhora Ana Paula Ribeiro, informo que o seu plano Plus possui cobertura para sessões de fisioterapia.
> 
> Ressalto, contudo, que este procedimento está sujeito ao cumprimento de uma carência de 180 dias a contar da data de adesão ao plano. Como a senhora aderiu ao plano em 01/09/2026, o referido prazo será concluído em 28/02/2027.

**Sessão 1**

Beneficiário: Qual a carência para exames complexos?

> Prezada senhora Ana Paula Ribeiro, a carência para a realização de exames complexos, como ressonância magnética, tomografia computadorizada, cintilografia, PET-CT e exames genéticos, é de 180 dias contados a partir da data de adesão ao seu plano.
> 
> Como a senhora aderiu ao plano em 01/09/2026, este prazo será cumprido em 28/02/2027. Ressalto que, após esse período, tais procedimentos exigirão autorização prévia da Aurora Saúde.

**Sessão 1**

Beneficiário: Como funciona o reembolso no meu plano?

> Prezada senhora Ana Paula Ribeiro, como beneficiária do plano Plus, a senhora possui direito ao reembolso para consultas e exames realizados fora da rede credenciada. O valor reembolsado corresponde a até uma vez o valor da tabela Aurora para o procedimento, respeitando o limite do valor efetivamente pago.
> 
> Para solicitar o reembolso, a senhora deve acessar o aplicativo Aurora Saúde, selecionar o menu "Reembolso > Nova solicitação" e anexar a nota fiscal ou recibo (contendo nome e CPF/CNPJ do prestador, nome do paciente, data, descrição do procedimento e valor) e o pedido médico. O prazo para envio da solicitação é de até 180 dias após a data do atendimento, e o pagamento ocorre em até 30 dias corridos após a entrega da documentação completa.

**Sessão 1 · histórico resumido antes deste turno**

Beneficiário: A teleconsulta tem custo?

> Prezada senhora Ana Paula Ribeiro, a teleconsulta não possui custo adicional e não há cobrança de coparticipação para a sua utilização, estando disponível em todos os planos da Aurora Saúde.
> 
> O pronto atendimento virtual funciona 24 horas por dia, sete dias por semana, enquanto as consultas agendadas com especialistas ocorrem de segunda a sábado, das 7h às 22h. Para acessar o serviço, basta utilizar o aplicativo Aurora Saúde, selecionando a opção "Teleconsulta".

**Sessão 1**

Beneficiário: Qual foi a primeira pergunta que eu fiz nesta conversa?

> Prezada senhora Ana Paula Ribeiro, a primeira pergunta realizada por vossa senhoria nesta conversa foi sobre a cobertura de fisioterapia em seu plano.

**Sessão 1 · histórico resumido antes deste turno**

Beneficiário: Voltando ao primeiro assunto: a partir de quantas sessões ele passa a exigir autorização prévia?

> Prezada senhora Ana Paula Ribeiro, conforme as diretrizes da Aurora Saúde, as terapias seriadas, como a fisioterapia, passam a exigir autorização prévia da operadora quando o tratamento ultrapassar o limite de 12 sessões.

</details>

## M05 — Sessão retomada com --sessao depois de fechar o terminal
Beneficiário 1002 · critério de aceitação: Entendimento de statefulness

### Comparação dos turnos avaliados

#### Sessão 2: "Do que estávamos falando?"
Critério: recupera o assunto da sessão retomada

**Com memória** (✅ respondido)

Memórias de longo prazo injetadas: nenhuma

> Prezada senhora Maria Souza Lima, estávamos tratando de sua consulta sobre as diferenças entre os planos Essencial e Plus, especificamente no que se refere à rede credenciada e às condições de reembolso oferecidas pela Aurora Saúde.

**Sem memória** (❌ respondido) — falhas: não contém /Plus/

> Prezada senhora Maria Souza Lima, esta é a nossa primeira interação nesta sessão e não constam registros de atendimentos anteriores em nosso histórico. Como sou a assistente virtual da Aurora Saúde, estou à disposição para esclarecer dúvidas administrativas sobre seu plano Essencial, como rede credenciada, carências, reembolsos ou autorizações. Em que posso auxiliá-la hoje?

### Memória de longo prazo ao final do cenário

| id | tipo | conteúdo | estado |
|---|---|---|---|
| #1 | relacionamento | Em 29/11/2026, a beneficiária manifestou interesse em realizar o upgrade do plano Essencial para o plano Plus. | ativa |

<details><summary>Conversa completa (com memória)</summary>

**Sessão 1**

Beneficiário: Estou pensando em mudar do plano Essencial para o Plus. Quais são as diferenças de rede e de reembolso?

> Prezada senhora Maria Souza Lima, as principais diferenças entre os planos são as seguintes:
> 
> *   **Rede Credenciada:** O plano Essencial possui abrangência regional, limitada ao estado de São Paulo. Já o plano Plus possui abrangência nacional, permitindo o atendimento em todo o território brasileiro.
> *   **Reembolso:** O plano Essencial não oferece direito a reembolso. No plano Plus, o beneficiário possui direito a reembolso de até uma vez o valor da tabela Aurora para consultas e exames realizados fora da rede credenciada.
> 
> Caso deseje prosseguir com a solicitação de alteração de plano, este procedimento exige análise humana. Por gentileza, entre em contato com a nossa central de atendimento pelo número 0800 123 4567 para que possamos auxiliá-la.

**Sessão 2 (retomada com --sessao)**

Beneficiário: Do que estávamos falando?

> Prezada senhora Maria Souza Lima, estávamos tratando de sua consulta sobre as diferenças entre os planos Essencial e Plus, especificamente no que se refere à rede credenciada e às condições de reembolso oferecidas pela Aurora Saúde.

</details>
