# App do iPhone sem conta Apple (AltStore ou SideStore)

Enquanto não há conta Apple Developer, o app do iPhone sai como um arquivo `.ipa` sem assinatura. Cada pessoa o instala pela AltStore ou pela SideStore, que o assinam com o Apple ID gratuito dela.

## O que muda em relação à App Store

- O app vale 7 dias. Depois disso, precisa ser renovado pela AltStore ou pela SideStore; sem renovar, ele não abre.
- Cabem no máximo 3 apps instalados assim por Apple ID, contando a própria AltStore ou SideStore.
- Não há notificações push: o Apple ID gratuito não tem permissão para elas. Ao ativar em Perfil, o app mostra que não foi possível.
- Cada versão nova é um `.ipa` novo, instalado pela pessoa.
- A Apple pensou a assinatura gratuita para o desenvolvedor testar no próprio aparelho. Serve para um teste com poucas pessoas, não para o lançamento.

## Gerar o `.ipa`

O workflow `.github/workflows/ios-sem-assinatura.yml` compila o app num Mac do GitHub Actions. Ele roda quando uma tag `ios-ipa-*` chega ao GitHub:

```bash
git tag ios-ipa-1
git push <remote> ios-ipa-1
```

Ao terminar, o arquivo fica em Actions → a execução → Artifacts, por 14 dias. O app aponta para `https://lume.software`.

## Instalar no iPhone

Use um Apple ID criado só para isso: a senha é digitada no AltServer ou na SideStore.

### SideStore (recomendada)

Depois da primeira instalação, a SideStore renova os 7 dias pelo próprio iPhone, sem computador. Siga o guia em https://docs.sidestore.io. Com ela instalada, abra o `.ipa` do Lume pela SideStore.

### AltStore Classic

1. No computador, instale o AltServer (https://altstore.io). No Windows, ele precisa do iTunes e do iCloud baixados do site da Apple, não da Microsoft Store.
2. Ligue o iPhone no computador e, pelo AltServer, instale a AltStore.
3. No iPhone, em Ajustes → Geral → VPN e Gerenciamento de Dispositivos, confie no seu Apple ID.
4. Em Ajustes → Privacidade e Segurança, ligue o Modo de Desenvolvedor.
5. Abra o `.ipa` do Lume pela AltStore (aba My Apps, botão +).
6. Para renovar, deixe o iPhone e o computador no mesmo Wi-Fi com o AltServer aberto, ao menos uma vez por semana.
