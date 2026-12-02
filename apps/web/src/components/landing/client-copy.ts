/**
 * What the landing says about the client portal and signing (`#cliente`, the portal pill, the FAQ, the
 * JSON-LD and the hero fact), in one place so the page says the same thing everywhere.
 *
 * A plain module, not a client one: the page (a server component) reads these strings, and a value
 * exported from a "use client" file reaches a server component as a client reference, not as text.
 *
 * It describes what Phase B of `docs/plano-portal-cliente-e-assinatura.md` ships: fields placed on the
 * PDF, the client signing in the portal (a code by e-mail) and other signers by an e-mail link confirmed
 * with a code, the PDF sealed in PAdES by Justisia's self-signed seal with a completion certificate,
 * `/verify`, and both copies filed in the case's Cofre. It claims no ICP-Brasil or qualified signature:
 * that waits for Phase C.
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

/** The copy the landing shows. */
export const CLIENT_COPY: ClientCopy = {
  title: "O cliente assina pelo celular",
  paragraph: "Você marca no PDF onde cada pessoa assina e envia pelo caso. O cliente assina na tela, e o PDF selado volta ao Cofre do caso com o certificado.",
  marks: [
    { label: "Enviado", caption: "No escritório" },
    { label: "Assinado", caption: "No celular do cliente" },
    { label: "Selado", caption: "De volta ao Cofre do caso" },
  ],
  facts: [
    { label: "Entrada", value: "O cliente entra no portal com um código no e-mail. Outras pessoas recebem um link e confirmam com um código." },
    { label: "Assinatura", value: "Digitada ou desenhada nos campos que você marcou, na ordem que você definir." },
    { label: "Selo", value: "O PDF sai com o selo PAdES da Justisia e um certificado com data, hora, IP e SHA-256." },
    { label: "Cofre", value: "O PDF assinado e o certificado vão sozinhos para o caso. Qualquer alteração aparece em /verify." },
  ],
  link: { label: "Conferir um PDF assinado", href: "/verify" },
  pill: {
    title: "Portal do cliente",
    description: "Envie documentos para o cliente assinar, peça arquivos e libere cobranças de cada caso. O PDF assinado volta selado ao Cofre, com o certificado.",
  },
  faq: {
    q: "Como o meu cliente assina um documento?",
    a: "Você escolhe o PDF no caso, marca onde cada pessoa assina e envia. O cliente entra no portal com um código de 6 dígitos enviado ao e-mail; quem não é cliente recebe um link e confirma com um código. Cada pessoa assina na tela, digitando ou desenhando. No fim, a Justisia sela o PDF no padrão PAdES, gera um certificado com data, hora, IP e SHA-256 de cada assinatura e salva os dois no caso. Qualquer pessoa confere o arquivo na página /verify. É uma assinatura eletrônica com o selo da Justisia, sem certificado ICP-Brasil. Pelo mesmo portal o cliente envia os documentos que você pedir e os comprovantes das cobranças.",
  },
  hero: { label: "Seu cliente", value: "assina pelo celular" },
  jsonLd: "Software jurídico com IA que confere cada citação contra a fonte, organiza prazos e documentos e tem portal do cliente com assinatura eletrônica e PDF selado.",
};
