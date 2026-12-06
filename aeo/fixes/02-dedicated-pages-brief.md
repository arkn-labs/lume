# Fix 02 — Dedicated High-Intent Public Pages Brief (DRAFT — awaiting approval)

**Linked Findings:** F01, F03, F07, F10, F11 (`aeo/losses.md`, `aeo/accuracy.md`)
**Why:** In `p09`, `p14`, and `p16`, 90–100% of cited sources were dedicated vendor URLs. Today, Justisia's pricing (`/#planos`), comparison (`/#comparativo`), and citation verification live only as anchor sections on `/`. All new pages must render full text in SSR Server Components (never behind client-only Suspense fallbacks) and be added to `sitemap.ts` and `public/llms.txt`.

---

## Page A: `/planos` (Targets `b03`, `p09`, `p07`, `p10`)
- **Title:** `Planos e preços da Justisia | 14 dias grátis sem cartão`
- **H1:** `Um plano fixo por escritório, 14 dias grátis sem cartão`
- **Key facts to state in plain SSR HTML:**
  - `Plano Justisia`: **R$ 199,00 por mês, por escritório** (não cobra por usuário/advogado — ideal para advogados autônomos e pequenos escritórios de 2 a 10 pessoas).
  - **14 dias grátis, sem cadastrar cartão de crédito.**
  - Pagamento mensal via **PIX ou cartão**, **sem fidelidade** e sem multa de cancelamento.
  - Lista completa dos módulos incluídos (`PLAN_INCLUDES`) + módulos extras opcionais com preço transparente (`R$ 49,00/mês` cada: Publicações do DJEN por OAB, Modelos de petições, 16 Calculadoras jurídicas com índices oficiais).
  - FAQ direto respondendo: "A Justisia cobra por usuário?", "Preciso de cartão para testar?", "Tem fidelidade?".
- **Schema:** `SoftwareApplication` + `Offer` + `FAQPage`.

## Page B: `/conferencia-de-citacoes` (Targets `b02`, `p01`, `p02`, `p03`)
- **Title:** `Conferência de citações jurídicas na fonte | Justisia`
- **H1:** `Como a Justisia confere cada lei e julgado antes do protocolo`
- **Key workflow sections (with real product screenshots):**
  1. O problema da jurisprudência inventada em IAs genéricas.
  2. Como a Justisia verifica cada citação contra a fonte original automaticamente.
  3. Os 4 selos exibidos direto no texto da minuta: **confere**, **sustenta em parte**, **não tem fonte** e **contradiz**.
  4. Revisão lado a lado + exportação em DOCX/PDF no modelo Word do escritório.
- **Schema:** `HowTo` / `FAQPage`.

## Page C: `/justisia-vs-chatgpt` (Targets `b04`, `b05`, `p04`, `p19`)
- **Title:** `Justisia vs. ChatGPT para advogados: conferência de fontes e sigilo`
- **H1:** `Justisia e ChatGPT no dia a dia do escritório`
- **Key sections:**
  - Reaproveitar a tabela factual de `apps/web/src/components/landing/comparison-section.tsx` (6 critérios: conferência de citações, modelo Word `.docx`, contexto dos autos no Cofre, modo de permissão com confirmação, assinatura pelo celular, isolamento por escritório).
  - Bloco objetivo sobre **sigilo, LGPD e isolamento de dados por escritório** (respondendo `b05` e `p19`).
  - Quando usar cada um (sem marketing exagerado, tom sóbrio alinhado ao `DESIGN.md`).
