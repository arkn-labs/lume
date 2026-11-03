/** The server refuses a turn past the office's usage limit with this status. */
export const USAGE_LIMIT_STATUS = 402;

/**
 * The server's refusal points to Plano to buy more, which the app stores do not allow inside an app. The
 * app keeps only when the limit renews, which the server's message names as "renova em 01/12".
 */
export function appUsageMessage(serverMessage: string | undefined) {
  const renews = serverMessage?.match(/renova em (\d{2}\/\d{2})/)?.[1];
  return renews
    ? `O limite de uso do Lume deste mês acabou. Ele renova em ${renews}.`
    : 'O uso disponível do Lume acabou. Fale com o responsável pelo escritório.';
}
