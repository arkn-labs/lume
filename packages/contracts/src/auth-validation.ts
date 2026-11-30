import { z } from "zod";

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Informe um e-mail válido.")),
  password: z.string().min(1, "Informe sua senha."),
});

export const signUpSchema = signInSchema.extend({
  name: z.string().trim().min(2, "Informe seu nome completo.").max(120, "Use até 120 caracteres."),
  officeName: z.string().trim().min(2, "Informe o nome do escritório.").max(160, "Use até 160 caracteres."),
  password: z.string().min(8, "Use pelo menos 8 caracteres.").max(128, "Use até 128 caracteres."),
});

export function authErrorMessage(code?: string) {
  const messages: Record<string, string> = {
    INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha incorretos.",
    INVALID_PASSWORD: "E-mail ou senha incorretos.",
    USER_NOT_FOUND: "E-mail ou senha incorretos.",
    USER_ALREADY_EXISTS: "Já existe uma conta com este e-mail. Entre para continuar.",
    USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Já existe uma conta com este e-mail. Entre para continuar.",
    PASSWORD_TOO_SHORT: "Use pelo menos 8 caracteres na senha.",
    PASSWORD_TOO_LONG: "Use até 128 caracteres na senha.",
    INVALID_EMAIL: "Informe um e-mail válido.",
    TOO_MANY_REQUESTS: "Muitas tentativas. Aguarde um minuto e tente novamente.",
    INVALID_SIGN_UP: "Confira o nome, o escritório, o e-mail e a senha informados.",
    EMAIL_NOT_VERIFIED: "Confirme seu e-mail para entrar. Enviamos um novo link para sua caixa de entrada.",
    CAPTCHA_FAILED: "Não foi possível confirmar a verificação. Tente novamente.",
    LEGAL_ACCEPTANCE_REQUIRED: "Para criar a conta, aceite a versão atual dos Termos de uso e da Política de privacidade.",
    PORTAL_ACCOUNT: "Este e-mail é de um acesso ao Portal do cliente. Entre pelo portal, em /client.",
    PORTAL_INVITATION_REQUIRED: "O acesso ao portal do cliente é liberado pelo convite do escritório.",
    INVALID_OTP: "Código inválido. Confira os 6 dígitos e tente novamente.",
    OTP_EXPIRED: "Este código expirou. Peça um novo código para entrar.",
    TOO_MANY_ATTEMPTS: "Muitas tentativas com código incorreto. Peça um novo código.",
    EMAIL_DELIVERY_UNAVAILABLE: "O envio de código por e-mail não está configurado neste ambiente. Entre com senha ou fale com o escritório.",
    EMAIL_DELIVERY_FAILED: "Não foi possível enviar o código por e-mail agora. Tente novamente em instantes ou entre com senha.",
    PASSWORD_ALREADY_SET: "Esta conta já possui uma senha. Use a opção de alterar senha.",
  };
  return messages[code ?? ""] ?? "Não foi possível continuar. Tente novamente em instantes.";
}
