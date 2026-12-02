---
id: contract-desensitize
label: Anonimização de contratos e documentos jurídicos
description: Anonimize um contrato ou documento jurídico para compartilhamento externo, substituindo de forma consistente informações identificadoras e sensíveis. Sempre produza uma cópia anonimizada e um mapeamento interno separado. Use para tarjamento, anonimização, pseudonimização ou remoção de informações reais das partes.
---

# Anonimização de contratos e documentos jurídicos

Crie uma cópia externa utilizável e impeça que o texto restante revele as partes reais por identificadores diretos ou fragmentos de contexto.

## Limites do ambiente da Justisia

1. Use apenas o caso em contexto, o Cofre e os recursos expostos a esta sessão. Leia apenas o que a tarefa exigir, preserve a procedência e escreva em outro caso somente quando a pessoa pedir expressamente esse destino. Trate fontes externas conectadas como somente leitura, salvo se a pessoa autorizar expressamente uma ação de escrita compatível.
2. Grave os dois artefatos em documento da Justisia (`k5_artifacts_draft` para texto, `k5_artifacts_page` para conteúdo tabular ou visual) ou no Cofre. Nunca sobrescreva a fonte.
3. Sempre crie um mapeamento JSON interno separado, inclusive quando a pessoa pedir apenas a cópia anonimizada. O mapeamento é exigido para auditoria e restauração controlada.
4. Trate o mapeamento como material interno sensível. Nunca o anexe, incorpore ou divulgue junto com a cópia anonimizada externa.

## Ambiente de execução para DOCX

Para DOCX, o único caminho de escrita permitido é o comando local `sanitize` em `legal-docx-revisor`. Apesar do nome do arquivo do cliente, esse comando faz substituições simples localmente nas partes XML visíveis do Word e não envia o documento ao DXE.

> Ainda não disponível na Justisia: o comando `sanitize` roda fora do servidor da Justisia. Não prometa a cópia DOCX anonimizada; entregue o mapeamento e o texto anonimizado em documento da Justisia e diga que falta gerar o DOCX.

O mapeamento é um objeto JSON cujas chaves são os marcadores e cujos valores são as strings originais exatas, por exemplo `{ "[PARTE_A]": "Example Holdings Ltd." }`. Monte-o somente depois de revisar o texto extraído de todas as partes. O sanitizador preserva o pacote e substitui texto no documento principal, em cabeçalhos, rodapés, comentários, notas de rodapé, notas de fim, exclusões textuais do controle de alterações, texto das propriedades do documento, nós de texto de XML personalizado e destinos de relacionamentos externos, inclusive valores divididos entre runs do Word. Ele faz uma verificação de resíduo zero sobre o mesmo escopo de texto. Ele não anonimiza nomes de arquivo, imagens incorporadas, arquivos binários incorporados nem a maioria dos atributos XML, como os autores do controle de alterações; trate esses itens separadamente quando o limite de divulgação exigir.

## Fluxo de trabalho

### 1. Confirme o limite de divulgação

Identifique o destinatário pretendido, a finalidade, a utilidade exigida do documento e o formato do arquivo. Quando o público ou a divulgação permitida não estiverem claros, adote o tratamento mais conservador e declare a suposição.

### 2. Inventarie as informações sensíveis

Examine o documento completo e identifique:

- nomes de partes e afiliadas, abreviações, marcas, produtos, projetos e números de referência;
- nomes de pessoas, assinaturas, identificadores, dados de contato, endereços e informações de conta;
- preços e informações bancárias, fiscais, técnicas, de segurança, de credenciais e comerciais confidenciais;
- combinações de contexto que possam reidentificar uma parte depois da remoção dos identificadores diretos.

Não presuma que esta lista define a lei de privacidade aplicável. Se a pessoa perguntar o que precisa ser removido por força de lei, verifique essa questão pelas fontes autorizadas da jurisdição ativa.

### 3. Execute o sanitizador

Crie o mapeamento interno, execute o `sanitize` e confirme que a saída anonimizada existe. O mesmo valor de origem deve receber o mesmo marcador em todo o documento. Nunca use o `save` do DXE, o controle de alterações ou uma biblioteca genérica de DOCX para anonimizar.

### 4. Faça uma varredura de resíduos

Releia a saída anonimizada independentemente da lista original de substituições. Procure nomes, abreviações, domínios, endereços, fragmentos de contas, números, assinaturas, texto em imagens, metadados, comentários, controle de alterações e pistas de contexto. Acrescente ao JSON de mapeamento toda entidade textual que tenha escapado e execute novamente o `sanitize` a partir da fonte original. Uma primeira passada de substituição não é conclusão.

### 5. Entregue separadamente

Entregue o arquivo anonimizado e um breve relatório de cobertura. Mantenha o JSON de mapeamento dentro do caso, claramente marcado como interno, e nunca sugira que a anonimização, por si só, torna a divulgação juridicamente permitida.

## Arquivos Markdown e de texto simples

O DXE e o comando local `sanitize` processam apenas DOCX. Para `.md` e `.txt`, leia a fonte completa, monte o mesmo JSON de mapeamento de marcador para valor original, aplique substituições literais do valor original mais longo para o mais curto e grave uma cópia anonimizada separada em documento da Justisia ou no Cofre. Releia o resultado e verifique que nenhum valor do mapeamento permanece. Nunca sobrescreva a fonte nem omita o mapeamento.

## Saída

```markdown
# Relatório de anonimização
- Fonte: [arquivo e versão]
- Cópia anonimizada: [documento da Justisia ou local no Cofre]
- Público / finalidade: [valor ou suposição]
- Categorias substituídas: [lista]
- Varredura de resíduos: [concluída / limitações]
- Mapeamento interno: [documento da Justisia ou local no Cofre separado, dentro do caso; não destinado a entrega externa]
- Itens não resolvidos: [imagens, metadados ou outros itens que exigem tratamento manual]
```

## Salvaguardas

- Nunca modifique nem exclua o arquivo de origem.
- Nunca omita o mapeamento interno nem o exponha em um entregável externo.
- Mantenha o mapeamento como artefato interno separado; nunca o incorpore à cópia anonimizada nem o envie externamente.
- Não afirme que o arquivo é anônimo quando restar risco residual de reidentificação.
- Não remova obrigações substantivas apenas porque contêm fatos sensíveis.
