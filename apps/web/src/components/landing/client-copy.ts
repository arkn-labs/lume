/**
 * What the landing says about the client portal and signing (`#cliente`, the portal pill, the FAQ, the
 * JSON-LD and the hero fact), in one place so the page says the same thing everywhere.
 *
 * A plain module, not a client one: the page (a server component) reads these strings, and a value
 * exported from a "use client" file reaches a server component as a client reference, not as text.
 *
 * `CLIENT_COPY` describes what ships at the end of Phase A of `docs/plano-portal-cliente-e-assinatura.md`:
 * the code by e-mail, the link by e-mail or WhatsApp, the list of what is pending, the simple electronic
 * acceptance, the documents the office asks for and the charges. `CLIENT_COPY_PHASE_B` is the copy for
 * the day the new signature (fields on the PDF, the sealed PDF, the audit certificate, `/verificar`) is in
 * production; it is not used until then. To switch, point `CLIENT_COPY` at it and draw the Phase B scene
 * noted in `client-scene.tsx`.
 */

type ClientCopy = {
  title: string;
  paragraph: string;
  /** The three marks under the scene, in order. */
  marks: readonly [{ label: string; caption: string }, { label: string; caption: string }, { label: string; caption: string }];
  facts: readonly { label: string; value: string }[];
  /** A quiet link under the facts, when there is a public page to show. */
  link?: { label: string; href: string };
  pill: { title: string; description: string };
  faq: { q: string; a: string };
  /** The hero's fact. */
  hero: { label: string; value: string };
  /** The SoftwareApplication description in the JSON-LD. */
  jsonLd: string;
};

const marks = [
  { label: "Enviado", caption: "No escritório" },
  { label: "Aberto", caption: "No celular do cliente" },
  { label: "Assinado", caption: "De volta ao caso" },
] as const;

const hero = { label: "Seu cliente", value: "assina pelo celular" };

/** Phase A: the portal with the simple electronic acceptance. Live. */
const PHASE_A: ClientCopy = {
  title: "O cliente assina pelo celular",
  paragraph: "Você envia o PDF pelo caso e o cliente recebe o link por e-mail ou WhatsApp. Ele vê numa lista o que falta e assina na mesma tela. O que ele assina ou envia aparece no caso e no seu Início.",
  marks,
  facts: [
    { label: "Entrada", value: "Um código de 6 dígitos no e-mail. O cliente não precisa criar senha." },
    { label: "Assinatura", value: "O aceite eletrônico registra o nome, a data e a hora, o IP e o SHA-256 do PDF." },
    { label: "Documentos", value: "Peça o RG ou um comprovante. O cliente fotografa com o celular e o arquivo chega ao caso." },
    { label: "Cobranças", value: "O cliente baixa o boleto das cobranças que você liberar e envia o comprovante." },
  ],
  pill: {
    title: "Portal do cliente",
    description: "Envie documentos para o cliente assinar, peça arquivos e libere cobranças de cada caso. O cliente entra com um código no e-mail, e o que ele assina ou envia volta para o caso.",
  },
  faq: {
    q: "Como o meu cliente assina um documento?",
    a: "Você envia o PDF pelo caso e o cliente recebe o link por e-mail ou WhatsApp. Ele entra com um código de 6 dígitos enviado ao e-mail, lê o documento e assina com um aceite eletrônico, que registra o nome, a data e a hora, o IP e o SHA-256 do arquivo. Pelo mesmo portal ele envia os documentos que você pedir e os comprovantes das cobranças, e vê só o que você liberar de cada caso.",
  },
  hero,
  jsonLd: "Software jurídico com IA que confere cada citação contra a fonte, organiza prazos e documentos e tem portal do cliente com assinatura pelo celular.",
};

/** Phase B: fields on the PDF, the sealed PDF and the certificate. Not used until it ships. */
export const CLIENT_COPY_PHASE_B: ClientCopy = {
  title: "O cliente assina pelo celular",
  paragraph: "Você envia o documento do caso. O cliente abre o link, assina na tela e o PDF assinado volta para o caso.",
  marks,
  facts: [
    { label: "Entrada", value: "Um código no e-mail. O cliente não cria senha." },
    { label: "Pedidos", value: "Peça RG, comprovante ou procuração e receba o arquivo no caso." },
    { label: "Registro", value: "Cada assinatura gera um certificado com data, hora, IP e hash do PDF." },
  ],
  link: { label: "Ver como o cliente confere uma assinatura", href: "/verificar" },
  pill: {
    title: "Portal do cliente",
    description: "Envie documentos para o cliente assinar, peça arquivos e libere cobranças de cada caso. O PDF assinado e o certificado voltam para o caso.",
  },
  faq: {
    q: "Como o meu cliente assina um documento?",
    a: "Você envia o PDF pelo caso. O cliente recebe um e-mail, entra com um código e assina na tela do celular ou do computador. O PDF assinado e o certificado ficam no caso.",
  },
  hero,
  jsonLd: "Software jurídico com IA que confere cada citação contra a fonte, organiza prazos e documentos e envia documentos para o cliente assinar pelo portal.",
};

/** The copy the landing shows today. */
export const CLIENT_COPY: ClientCopy = PHASE_A;
