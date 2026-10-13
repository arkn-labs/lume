# Jornadas e reprodução

O Calc permanece no escritório pessoal. Vínculos com clientes ou casos autorizados são metadados privados. A ação **Compartilhar memória neste caso** cria uma página no caso escolhido; somente participantes com acesso atual podem abri-la. Repetir a ação com a mesma chave devolve o mesmo documento e revalida o destino.

## Origem e revisão

PDF, DOCX, XLSX, CSV, TXT e imagens usam a extração de documentos e a tarefa `extraction.calc_inputs` do Lume. A admissão de conteúdo revalida sessão e acesso antes de cada chamada ao provedor. Sugestões exigem referência e citação literal verificável; valores ou caminhos sem suporte são descartados. Documentos extensos precisam ser divididos, com erro explícito em vez de corte silencioso.

A IA copia valores monetários documentais em reais. O Lume faz a conversão decimal para centavos e executa toda a matemática. Campos sem fonte ficam pendentes. O formulário oferece seleção e edição dos campos extraídos; aceitar uma sugestão não executa nem salva um cálculo automaticamente.

JSON usa leitura direta, sem IA, e pode conter parâmetros completos, `input` de uma exportação ou caminhos parciais, como `entries.0.amountCents`. Nesse formato, unidades seguem o contrato: valores monetários são centavos inteiros. Caminhos perigosos e posições que deixariam lacunas em arrays são rejeitados.

Cada importação privada tem nome, SHA-256, data e sugestões. Cada revisão é outro registro imutável. A versão do cálculo congela valor extraído, valor revisado, valor efetivamente utilizado, citação, referência, pessoa responsável e data. Mudanças posteriores não alteram a origem de versões antigas. O fluxo recebe arquivos escolhidos pela pessoa; não lê automaticamente documentos restritos de outros casos.

## Rascunhos, versões e cenários

Rascunhos aceitam campos incompletos e não são memórias calculadas. A revisão do rascunho é otimista: uma aba antiga não sobrescreve mudanças de outra. Retomar restaura campos, parcelas, pagamentos e opções avançadas. Revisar um cálculo salvo mantém a referência à versão de partida.

Salvar um cálculo valida os mesmos contratos do formulário, calcula no servidor e cria uma versão imutável. Conflitos preservam a versão existente. Duplicar cenário cria outro cálculo, mantendo as referências de origem. Regenerar parcelas identifica competência e espécie da obrigação; pagamentos antigos sem chave são reaproveitados quando a correspondência é única. Marcos explícitos de juros também são preservados. Ambiguidades e retirada de parcela paga exigem correção explícita.

## Documentos e propostas

**Gerar documento privado** copia a memória salva para um documento do Lume. **Compartilhar memória neste caso** copia essa versão para uma página do caso, após verificar acesso ao destino. Uma associação persistida registra cálculo, versão, documento e versão do documento. Revisões futuras do cálculo ou documento não mudam essa associação.

Propostas de honorários guardam ID e versão do cálculo usado como base. PDF, CSV e JSON exportam memória, fórmulas, índices, tabelas, cronogramas e origem revisada. A exportação do escritório inclui rascunhos, importações, revisões e associações, respeitando a pessoa proprietária.

## Regras de manutenção

O motor `2026.10.1` mantém contratos, algoritmo e primitivas próprios em `legacy-*`. O motor `2026.10.2` conserva índices e tabelas utilizados em cada memória. A reprodução penal consulta a fração congelada, mesmo após mudança do catálogo; PASEP e RGPS usam as tabelas congeladas. Ler ou exportar uma versão usa a memória original, sem nova consulta ao BCB.

Toda mudança futura de fórmula, convenção ou arredondamento exige outro identificador de motor e a preservação da implementação anterior. Nunca reutilize um identificador para alterar resultados já publicados. Série ausente, cobertura histórica insuficiente ou motor desconhecido produz indisponibilidade explícita; a memória original permanece disponível.

Verificações: `calc-journeys.test.ts`, `calc-service.test.ts`, `calc-advanced.test.ts` e `calc-journeys.e2e.ts`. As contas e documentos dos testes são fictícios; resultados esperados são literais e independentes do motor.
