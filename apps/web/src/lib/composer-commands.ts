export type ComposerCommand = {
  id: string;
  label: string;
  description: string;
  keywords: string;
};

export const COMPOSER_COMMANDS: ComposerCommand[] = [
  { id: 'nova', label: 'Nova conversa', description: 'Começa outra conversa com a Justisia', keywords: 'nova conversa limpar historico recomecar' },
  { id: 'anexar', label: 'Anexar documento', description: 'Anexa um documento ou planilha a esta mensagem', keywords: 'anexar documento planilha arquivo pdf enviar' },
  { id: 'foto', label: 'Anexar imagem', description: 'Anexa uma imagem a esta mensagem', keywords: 'foto imagem anexar escolher' },
  { id: 'gravar', label: 'Gravar áudio', description: 'Grava a sua voz e envia como mensagem', keywords: 'gravar audio voz microfone falar' },
  { id: 'manual', label: 'Modo Manual', description: 'A Justisia pede confirmação também para alterações rotineiras', keywords: 'manual permissao confirmar seguranca aprovar' },
  { id: 'completo', label: 'Modo Automático', description: 'A Justisia resolve rotinas e pede confirmação para ações críticas', keywords: 'alcada completo permissao automatico direto aprovar' },
  { id: 'limpar', label: 'Limpar o texto', description: 'Apaga o texto e as menções desta mensagem', keywords: 'limpar apagar texto rascunho' },
];
