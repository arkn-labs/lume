'use client';
import { Button } from '@/components/ui/button';

/** Who a WhatsApp message goes to: the client's name and phone as the CRM has them, and the office that sends it when known. */
export type PortalContact = { clientName: string; phone: string; officeName?: string };

/**
 * The client's number in `wa.me` form: digits with the country code. A number typed with `+` keeps
 * its own country; a Brazilian one with area code (10 or 11 digits) gets 55. Anything else is null,
 * and the link opens WhatsApp for the lawyer to pick the contact.
 */
export function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, '');
  if (phone.trim().startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? digits : null;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) return digits;
  return null;
}

export function whatsappHref(phone: string, text: string) {
  const number = whatsappNumber(phone);
  return `https://wa.me/${number ?? ''}?text=${encodeURIComponent(text)}`;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';
const greeting = (contact: PortalContact) => firstName(contact.clientName) ? `Olá, ${firstName(contact.clientName)}.` : 'Olá.';

/** The ready messages, short and in the lawyer's voice, since they go from the lawyer's own WhatsApp. */
export const whatsappText = {
  invite: (contact: PortalContact, link: string) =>
    `${greeting(contact)} Aqui está o seu acesso ao portal do cliente${contact.officeName ? ` de ${contact.officeName}` : ''}. O link vale por 7 dias: ${link}`,
  signature: (contact: PortalContact, title: string, link: string) =>
    `${greeting(contact)} ${contact.officeName ? `${contact.officeName} pediu` : 'Pedi'} a sua assinatura em "${title}". Abra no portal: ${link}`,
  task: (contact: PortalContact, title: string, link: string) =>
    `${greeting(contact)} ${contact.officeName ? `${contact.officeName} precisa` : 'Preciso'} de uma providência sua: "${title}". Responda no portal: ${link}`,
};

/** "Enviar pelo WhatsApp": opens WhatsApp (app or web) in a new tab with the message written. */
export function WhatsAppButton({ contact, text, variant = 'outline', size = 'default' }: { contact: PortalContact; text: string; variant?: 'outline' | 'ghost'; size?: 'default' | 'sm' }) {
  const known = whatsappNumber(contact.phone) !== null;
  return <Button asChild variant={variant} size={size}>
    <a href={whatsappHref(contact.phone, text)} target="_blank" rel="noopener noreferrer"
      title={known ? `Abre a conversa com ${contact.phone}` : 'Sem telefone no cadastro: escolha o contato no WhatsApp'}>
      Enviar pelo WhatsApp<span className="sr-only"> (abre em nova aba{known ? '' : '; escolha o contato'})</span>
    </a>
  </Button>;
}
