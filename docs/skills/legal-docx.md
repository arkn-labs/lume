---
id: legal-docx
label: Criação de novo documento Word jurídico
description: Crie um novo documento Word jurídico com qualidade de entrega, criando o documento com `k5_artifacts_draft` e obtendo o Word com `k5_artifacts_export_docx`. Use `legal-docx-revisor` quando um DOCX existente precisar manter sua formatação, seus comentários ou seu controle de alterações.
---

# Criar um novo DOCX jurídico

Use esta skill para um novo entregável em Word, como memorando, relatório de revisão de contrato, tabela com citações, parecer jurídico, avaliação de conformidade, relatório de pesquisa ou minuta. Se a pessoa forneceu um DOCX cuja formatação, cujos comentários ou cujo controle de alterações devam ser preservados, use `legal-docx-revisor`.

## Fluxo de trabalho

1. Conclua a pesquisa, a análise e a redação jurídicas com a skill jurídica aplicável. Para um novo documento jurídico, use `legal-research-drafting` para o conteúdo e a forma.
2. Prepare o título final, o corpo completo em Markdown, o idioma do documento e uma ressalva no mesmo idioma do documento. Em contratos, inclua no corpo em Markdown o bloco de assinaturas completo.
3. Crie o documento com `k5_artifacts_draft` e obtenha o Word com `k5_artifacts_export_docx`.
4. Confira no documento gerado o título, os títulos de seção, as tabelas, as citações e o texto.
5. Confirme que o arquivo gerado existe, abre como DOCX e contém o título, os títulos de seção, as tabelas, as citações e o texto substantivo esperados. Resolva todo erro encontrado na conferência antes da entrega.

## O que o documento deve conter

- **Título:** o título do documento.
- **Tipo:** memorando, relatório de revisão, contrato ou outro produto de trabalho.
- **Corpo:** o corpo completo e aprovado em Markdown, começando pelo título do documento.
- **Idioma:** o idioma do documento.
- **Ressalva:** por exemplo, "Este material é um rascunho de pesquisa para fins informativos e não constitui aconselhamento jurídico. Um advogado habilitado deve revisá-lo antes de qualquer uso ou confiança nele."

A ressalva deve usar o mesmo idioma natural do documento. Não mantenha o exemplo em português quando a pessoa pedir outro idioma.

Em contratos, escreva no corpo o bloco de assinaturas completo, no idioma do documento.

## Salvaguardas

- Escolha o formato de saída pelo produto de trabalho pedido, não pela extensão da fonte. Entradas em HTML, PDF, texto e DOCX usado apenas como fonte podem todas gerar um novo DOCX.
- Não use esta via de criação para sobrescrever ou reconstruir um DOCX existente que precise manter a formatação ou o histórico de revisões; nesse caso, use `legal-docx-revisor`.
- Use um nome descritivo em um documento da Justisia (`k5_artifacts_draft` para texto, `k5_artifacts_page` para conteúdo tabular ou visual) ou no Cofre, e nunca sobrescreva a fonte.
- Não afirme que houve entrega, salvo se o arquivo existir e as conferências finais de conteúdo tiverem passado.
