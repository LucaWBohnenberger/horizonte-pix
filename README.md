# Horizonte: do Pix à cota em menos de um minuto

Pague com um Pix de teste e receba uma cota tokenizada que é só sua, sem senha, sem frase secreta e sem nenhum termo técnico na tela.

Hacklab Glina 2026, desafio 8. **Cenário fictício: nenhum dinheiro, banco, cadastro ou investimento é real.**

| | |
|---|---|
| Aplicativo | https://horizonte-pix.vercel.app |
| Vídeo (2min20s) | https://horizonte-pix.vercel.app/pitch |
| Testes de falha ao vivo | https://horizonte-pix.vercel.app/provas |
| Contratos | [cotas e cofre](https://explore.testnet.tempo.xyz/address/0x128cc4502658dd0e5104b002169a6e98eb2b7a8e), [criação de contas](https://explore.testnet.tempo.xyz/address/0x1b74417215f319e987c75273d46340d79b6e1966), código verificado |

![Telas do aplicativo](docs/telas.png)

## Teste em um minuto

1. Abra o aplicativo e toque em **Entrar com biometria**. Sem leitor no aparelho, use **Entrar sem biometria**.
2. Escolha o valor, toque em **Continuar** e em **Pagar R$ 100,00** (nada é cobrado). O recibo mostra o tempo total.
3. Na tela inicial, toque em **Resgatar** e leia a frase antes de autorizar.
4. Toque em **Perdi o celular** para trocar de aparelho com a ajuda de duas pessoas.
5. Em **Provas**, toque em **Rodar as dez situações**.

## O que tem de novo

**O contrato escreve a frase que a pessoa autoriza.** Em geral a tela mostra um texto e o aparelho assina outra coisa, um código ilegível. Aqui a função [`fraseResgate`](contratos/Conta.sol) monta, dentro do contrato, "Resgatar 5,00 cotas e receber R$ 50,00 na minha conta." a partir dos números que serão executados. O resumo dessa frase é o que a biometria assina. Uma tela adulterada produz uma assinatura que o contrato recusa. Há um teste para isso: "tela mentirosa".

**O contrato é a memória do pagamento.** O "já processei este Pix" fica gravado junto com as cotas, na mesma transação. O servidor não tem banco de dados e pode reiniciar a qualquer momento. Dois servidores que não se conhecem não conseguem emitir duas vezes.

## Como funciona

```mermaid
sequenceDiagram
    actor P as Pessoa
    participant A as Aplicativo
    participant B as Banco simulado
    participant W as Webhook
    participant C as Contrato (rede de teste)
    P->>A: Entra com biometria
    A->>C: Cria a conta em segundo plano
    P->>A: Escolhe R$ 100 e paga
    A->>B: Cobrança selada (valor, conta, validade)
    B->>W: Aviso assinado, repetido até ter resposta
    W->>C: comprar(txid, conta, valor)
    Note over C: dinheiro de teste entra no cofre<br/>e 10 cotas saem, juntos ou nada
    C-->>W: confirmado, ou "já processado"
    A->>C: A compra está registrada?
    A->>P: Recibo
```

| Estado | Onde fica | Só avança quando |
|---|---|---|
| Cobrança | Selo HMAC devolvido ao aplicativo | o contrato informou o preço |
| Pagamento | Comprovante selado do banco simulado | a cobrança é válida e está no prazo |
| Entrega | Contrato, por `txid` | o aviso é autêntico e o valor confere |
| Recibo | Lido do contrato | a compra existe na rede |

**Resgate.** A pessoa assina, as cotas ficam reservadas no contrato e o [verificador](src/custodia.js) lê a transação. Ele só libera o pagamento se cinco conferências passarem: pedido no contrato oficial, autorização do dono com a frase certa, cadastro habilitado, preço vigente naquele bloco e dinheiro no cofre. O número da ordem é calculado pelo contrato, então repetir não cria outra. A resposta traz a trilha completa e o contrato guarda os eventos.

**Perda do celular.** Duas de três pessoas de confiança assinam o novo aparelho. Começa uma espera (15 segundos aqui, dias em produção) em que o dono pode cancelar. Depois, o aparelho antigo deixa de funcionar.

**Limite.** Cada conta resgata até R$ 1.000 por dia. Reduzir o limite exige biometria. Cada compra vai até R$ 5.000.

### O que é atômico e o que não é

O real de teste e a cota trocam de mãos na mesma transação. O Pix e a rede são sistemas separados e **não** compartilham uma transação. A ligação entre eles é feita por identificador único, repetição do aviso e conferência do contrato antes de qualquer nova tentativa. Se a rede cai com o Pix pago, o aplicativo diz que o pagamento entrou e que a entrega está pendente, e continua tentando.

### Quem pode o quê

| Papel | Pode | Não pode |
|---|---|---|
| Pessoa (biometria) | Resgatar, reduzir limite, cancelar troca de aparelho | |
| Operador | Entregar cotas de um Pix confirmado, pagar a taxa de rede | Mover ou resgatar cotas de alguém |
| Verificador | Marcar como pago um resgate já assinado | Criar resgate, emitir cotas |
| Gestor | Alterar o preço, se o cofre cobrir todas as cotas | Emitir cotas, mover cotas |

## Rodar e testar

Precisa de Node 22 ou mais novo.

```bash
npm ci
npm test
```

São 21 testes em uma rede local, sem chave e sem internet. Eles cobrem:

- mesmo aviso em quatro servidores independentes: uma emissão;
- quatro pedidos de pagamento do mesmo resgate, em dois verificadores: uma ordem;
- 60 operações sorteadas com o invariante "cofre ≥ valor das cotas" conferido a cada passo;
- assinatura com frase diferente, de outro aparelho, sem biometria, repetida ou vencida;
- mudança de preço entre a leitura e a execução;
- limite diário, recuperação, troca indevida cancelada;
- webhook falso, valor divergente, pagamento não confirmado, cobrança vencida, rede fora do ar e retorno da rede.

Para abrir o aplicativo, publique seus próprios contratos na rede de teste. As chaves nascem do `SEGREDO`, que não está no repositório. A taxa de rede vem do faucet oficial, sem cadastro.

```bash
echo "SEGREDO=$(openssl rand -hex 32)" > .env
npm run implantar
npm start
```

`node video/percurso.mjs` percorre o aplicativo em um Chrome com leitor de biometria virtual e acusa termo técnico na tela. `node video/gravar.mjs` grava as cenas no aplicativo real e `node video/montar.mjs` monta o vídeo (pede ffmpeg e Python com numpy e scipy). A música e os sons são sintetizados por `video/trilha.py`, sem gravações de terceiros. O vídeo apresenta o produto e esconde os avisos de ambiente de teste; o que é simulado está em "Limites conhecidos" e na página do vídeo.

## Como o tempo é medido

Começa no toque em "Entrar" (ou em "Comprar", para quem já tem conta) e termina quando o recibo aparece, depois da confirmação na rede. O recibo detalha cada etapa. No vídeo a jornada levou 10,7 segundos, com toques automáticos e pausas de leitura. Não foi medida com pessoas reais.

## Limites conhecidos

- Pix, banco, cadastro e reais são simulados. O cadastro habilita toda conta nova.
- A biometria foi testada com o leitor virtual do Chrome, não em vários celulares físicos.
- As chaves das três pessoas de confiança ficam no navegador de quem testa, para a demonstração caber em uma pessoa. Em produção, cada uma usaria o próprio aparelho.
- "Entrar sem biometria" guarda uma chave não exportável no navegador. Limpar os dados do site apaga o acesso.
- A passkey vale para o endereço do site. Mudar de domínio exige recuperação.
- O limite de requisições fica na memória de cada servidor. Em produção, iria para a borda.
- Se o operador for comprometido, pode emitir cotas sem Pix até o limite por compra, e cada emissão fica pública. Em produção, a entrada seria atestada pela custódia.
- Os contratos não passaram por auditoria externa.
- A demonstração depende da rede Tempo Moderato, que é de teste e pode sair do ar.

## Tecnologias e licenças

Código próprio sob [MIT](LICENSE). Em uso: [viem](https://viem.sh), [OpenZeppelin Contracts 5](https://docs.openzeppelin.com/contracts/5.x/) (verificação WebAuthn e P-256) e [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), todos MIT. Só no desenvolvimento: solc-js e esbuild (MIT) e Anvil (MIT ou Apache-2.0). O compilador Solidity, dentro do solc-js, é GPL-3: ele só gera o bytecode e não faz parte do que é entregue. Nenhum componente copyleft integra a solução. Sem framework de interface, fonte externa, imagem de terceiros ou rastreador.

Referências consultadas em 04/12/2026: [API Pix do Banco Central](https://github.com/bacen/pix-api) (nomes de campos), [requisições idempotentes](https://docs.stripe.com/api/idempotent_requests), [Web Authentication](https://www.w3.org/TR/webauthn-2/) e [documentação da rede Tempo](https://docs.tempo.xyz).

A organização visual segue convenções de aplicativos de banco digital brasileiros, como o Nubank. Nenhuma marca, logotipo ou arquivo foi copiado, e não há vínculo.

## Uso de IA

O código, os testes, os textos, o vídeo e a trilha foram produzidos com o Claude Code (Anthropic), a partir do desafio escolhido e das decisões de produto e identidade visual do autor. O aplicativo não usa IA para funcionar.
