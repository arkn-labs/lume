import 'server-only';
import { emailFrame } from '@/lib/email-frame';
import { personalChatEnvironment } from '@/lib/personal-chat/environment';

export const SIGN_CODE_MINUTES = 10;
export const SIGN_DOWNLOAD_DAYS = 30;

export function signEmailOrigin() {
  return new URL(personalChatEnvironment().BETTER_AUTH_URL || process.env.BETTER_AUTH_URL || 'http://localhost:3000').origin;
}

export function signCodeEmail(code: string) {
  return emailFrame({
    origin: signEmailOrigin(),
    subject: 'Seu código para assinar na Justisia',
    paragraphs: ['Digite este código na página de assinatura.'],
    code: `${code.slice(0, 3)} ${code.slice(3)}`,
    after: [`O código vale por ${SIGN_CODE_MINUTES} minutos e pode ser usado uma vez.`],
    footer: 'Se você não pediu este código, ignore a mensagem.',
  });
}

const deadlineFormat = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
});

export function signDeadline(expiresAt: string | null) {
  return expiresAt ? `Prazo para assinar: ${deadlineFormat.format(new Date(expiresAt))} (horário de Brasília).` : 'O escritório não definiu um prazo para assinar.';
}

export function signerNoticeEmail(kind: 'initial' | 'reminder' | 'deadline', input: {
  token: string; officeName: string; title: string; expiresAt: string | null;
}) {
  const origin = signEmailOrigin();
  const messages = {
    initial: { subject: 'Documento para assinar na Justisia', line: 'enviou um documento para você assinar' },
    reminder: { subject: 'Lembrete de assinatura na Justisia', line: 'aguarda sua assinatura' },
    deadline: { subject: 'Seu prazo de assinatura termina em breve', line: 'aguarda sua assinatura antes do fim do prazo' },
  };
  const message = messages[kind];
  return emailFrame({
    origin, subject: message.subject,
    paragraphs: [`${input.officeName} ${message.line} em “${input.title}”.`, signDeadline(input.expiresAt)],
    action: { label: 'Abrir página de assinatura', url: new URL(`/sign#${input.token}`, origin).href },
    footer: 'A Justisia vai pedir um código enviado a este e-mail para abrir o documento.',
  });
}

export function signDownloadEmail(token: string, officeName: string, title: string, portalUrl?: string) {
  const origin = signEmailOrigin();
  const query = new URLSearchParams({ token });
  const base = `${origin}/api/sign/download`;
  return emailFrame({
    origin, subject: 'Documento assinado disponível na Justisia',
    paragraphs: [`O documento “${title}”, de ${officeName}, está assinado.`],
    action: { label: 'Baixar PDF assinado', url: `${base}/signed?${query}` },
    secondaryAction: { label: 'Baixar certificado de conclusão', url: `${base}/recipient-certificate?${query}` },
    after: [
      ...(portalUrl ? [`O PDF assinado e o certificado também ficam no portal do cliente, para baixar quando precisar: ${portalUrl}`] : []),
      `Para conferir o PDF, envie o arquivo em ${origin}/verify.`,
    ],
    footer: `Os links de download valem por ${SIGN_DOWNLOAD_DAYS} dias. Guarde uma cópia dos arquivos.`,
  });
}
