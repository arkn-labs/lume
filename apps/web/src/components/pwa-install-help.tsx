"use client";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export interface InstallHelpProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseFocus: () => void;
}

/** How to add the Lume to the home screen when the browser has no prompt to offer. */
export function InstallHelpDialog({ open, onOpenChange, onCloseFocus }: InstallHelpProps) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onCloseFocus(); }}>
      <DialogTitle>Instalar a Justisia</DialogTitle>
      <DialogDescription>No iPhone ou iPad, abra a Justisia no Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”.</DialogDescription>
      <p className="text-sm text-muted-foreground">No Android ou computador, procure “Instalar aplicativo” ou “Adicionar à tela inicial” no menu do navegador. Se a opção não aparecer, continue usando a Justisia pelo navegador.</p>
      <p className="text-sm text-muted-foreground">O acesso aos dados do escritório precisa de internet.</p>
    </DialogContent>
  </Dialog>;
}
