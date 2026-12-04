# Textos para o formulário de entrega

Aba "Meu projeto" em hacklabglina.com/times. Prazo: 04/12/2026, 23h59.

## Resumo do projeto (1246 de 1.500)

```text
Para ter uma cota digital, ainda pedem que a pessoa guarde 12 palavras secretas e assine mensagens que ninguém entende. Um cliente de 55 anos, que nunca instalou nada disso, para no primeiro passo.

O Horizonte troca tudo isso por um Pix. A pessoa entra com biometria, escolhe o valor, paga um Pix de teste e recebe o recibo com as cotas. No vídeo, a jornada levou 11 segundos, do primeiro toque ao recibo. Nenhum termo técnico aparece nas telas do aplicativo.

A cota é dela. Só a biometria dela autoriza um resgate, e o site não consegue mover nada sozinho.

Duas ideias sustentam o projeto:

1. O contrato escreve, em português, a frase que a pessoa autoriza: "Resgatar 5,00 cotas e receber R$ 50,00 na minha conta." Essa frase faz parte da assinatura. Se uma tela mentir, a autorização não vale.

2. O contrato é a memória do pagamento. Aviso repetido, cinco avisos juntos ou servidor reiniciado: o mesmo Pix nunca vira duas cotas.

Também há resgate pago só após cinco conferências, limite diário e troca de celular com duas pessoas de confiança.

Funciona em rede de teste pública, com contratos verificados. Qualquer pessoa pode rodar dez situações de falha ao vivo na página Provas. Pix, banco, cadastro e reais são simulados.
```

## Link para o vídeo pitch

https://horizonte-pix.vercel.app/pitch

## Link para o repositório público

https://github.com/LucaWBohnenberger/horizonte-pix

## Link da solução

https://horizonte-pix.vercel.app

## Detalhes do projeto (5484 de 15.000)

```text
O QUE A SOLUÇÃO FAZ

O Horizonte leva uma pessoa do Pix à cota em menos de um minuto, sem senha, sem frase secreta e sem termo técnico. Ele cobre a jornada inteira: entrar, pagar, receber, conferir, resgatar e recuperar o acesso.

COMO TESTAR (1 minuto, sem login e sem instalar nada)

1. Abra o link da solução e toque em "Entrar com biometria". Se o aparelho não tiver leitor, use "Entrar sem biometria".
2. Escolha o valor, toque em "Continuar" e depois em "Pagar R$ 100,00" (nada é cobrado). O recibo mostra o tempo total. Em "Detalhes" há o tempo de cada etapa.
3. Toque em "Ver minhas cotas" e em "Resgatar". Leia a frase antes de autorizar.
4. Toque em "Perdi o celular" e confirme com duas pessoas. Depois da espera, o aparelho novo assume.
5. Toque em "Provas" e em "Rodar as dez situações". Elas rodam na hora, na rede de teste pública.

ONDE A TECNOLOGIA SOME

- Entrar: a pessoa vê a biometria. Por trás, uma passkey é criada e a conta inteligente nasce enquanto ela escolhe o valor.
- Pagar: a pessoa vê um Pix. Por trás, a cobrança é selada e o banco simulado avisa por webhook assinado.
- Receber: a pessoa vê um recibo. Por trás, o dinheiro de teste entra no cofre e as cotas saem na mesma transação.
- A taxa de rede é paga pelo serviço. A pessoa nem sabe que ela existe.

ONDE A PESSOA DECIDE

- Resgatar: ela lê uma frase e autoriza com biometria.
- Perder o celular: duas de três pessoas de confiança confirmam, há uma espera e o dono pode cancelar.

O QUE HÁ DE NOVO

1. O contrato escreve a frase. Em geral a tela mostra um texto e o aparelho assina um código ilegível. Aqui o próprio contrato monta a frase em português com os números que serão executados, e é ela que entra na assinatura. Uma tela adulterada gera uma assinatura recusada. Se o preço da cota mudar entre a leitura e a execução, a autorização também deixa de valer.
2. O contrato é a memória. O registro de que um Pix já foi processado é gravado junto com as cotas, na mesma transação. O servidor não tem banco de dados e pode reiniciar a qualquer momento.

PONTE COM A CUSTÓDIA

Um verificador lê a transação do resgate e só libera o pagamento simulado se tudo conferir: pedido no contrato oficial, autorização do dono com a frase certa, cadastro habilitado, preço vigente naquele bloco e dinheiro no cofre. O número da ordem é calculado pelo contrato, então repetir não paga duas vezes. A trilha aparece na tela e nos eventos públicos.

O QUE É ATÔMICO E O QUE NÃO É

O real de teste e a cota trocam de mãos na mesma transação, ou nada acontece. O Pix e a rede são sistemas separados e não compartilham uma transação. A ligação entre eles usa identificador único, repetição do aviso e conferência do contrato antes de tentar de novo. Se a rede cai com o Pix pago, a tela diz que a entrega está pendente e continua tentando. Nunca mostra sucesso falso.

TESTES REALIZADOS

21 testes automáticos em rede local, todos passando. Para repetir: npm ci e npm test.

- Quatro servidores independentes recebem o mesmo aviso: uma emissão.
- Quatro pedidos de pagamento do mesmo resgate, em dois verificadores: uma ordem.
- 60 operações sorteadas, conferindo a cada passo que o cofre cobre todas as cotas.
- Assinatura com frase diferente, de outro aparelho, sem biometria, repetida ou vencida: recusadas.
- Webhook falso, valor diferente, pagamento não confirmado, cobrança vencida, rede fora do ar e volta da rede.
- Limite diário, recuperação de acesso e troca indevida cancelada.

Na rede de teste pública: dez situações de falha, 10 de 10 como esperado, e a jornada completa percorrida em um Chrome com leitor de biometria virtual, com busca automática por termos técnicos nas telas.

COMO O TEMPO FOI MEDIDO

Do toque em "Entrar" até o recibo aparecer, já confirmado na rede. No vídeo foram 10,7 segundos, com toques automáticos e pausas de leitura. Não houve medição com pessoas reais.

TECNOLOGIAS

Solidity e OpenZeppelin Contracts, JavaScript com Node, viem e Web Authentication. Rede Tempo Moderato, de teste. Interface sem framework.

Contratos verificados:
- Cotas e cofre: 0x128cc4502658dd0e5104b002169a6e98eb2b7a8e
- Criação de contas: 0x1b74417215f319e987c75273d46340d79b6e1966
- Explorador: https://explore.testnet.tempo.xyz

DADOS FICTÍCIOS

Tudo é fictício: a estrutura Horizonte, o Pix, o banco, o cadastro, os reais, os preços e as pessoas de confiança. O código Pix da tela não tem chave nem instrução de pagamento real.

LIMITAÇÕES

- A biometria foi testada com leitor virtual, não em vários celulares físicos.
- As chaves das pessoas de confiança ficam no navegador de quem testa, para a demonstração caber em uma pessoa. A espera de recuperação é de 15 segundos. Em produção seriam aparelhos separados e dias de espera.
- O cadastro habilita toda conta nova.
- Se o operador for comprometido, pode emitir cotas sem Pix, de forma pública e com limite por compra. Em produção, a entrada seria atestada pela custódia.
- O limite de requisições fica na memória de cada servidor.
- Os contratos não passaram por auditoria externa.
- A demonstração depende de uma rede de teste de terceiros.

COMPONENTES DE TERCEIROS

viem, OpenZeppelin Contracts e qrcode-generator, todos com licença MIT. Só no desenvolvimento: solc-js e esbuild (MIT) e Anvil (MIT ou Apache-2.0). Nenhum componente copyleft integra a solução. Não há imagens, fontes ou marcas de terceiros. A organização visual segue convenções de aplicativos de banco digital brasileiros, sem vínculo com nenhum deles.
```

## Uso de IA (861 de 3.000)

```text
Ferramenta usada: Claude Code, da Anthropic.

Para quê: pesquisa sobre o edital, a rede de teste e as referências do desafio; escrita dos contratos, do servidor, da interface e dos testes; execução dos testes; gravação automática do vídeo a partir do aplicativo real; composição da trilha por código, sem músicas de terceiros; e redação do README e dos textos desta página.

Papel do autor: escolha do desafio, requisitos, direção de produto (interface o mais simples possível), referência visual e cores.

O que foi verificado: 21 testes automáticos, dez situações de falha na rede de teste pública e a jornada completa em navegador. Os números citados vêm dessas execuções.

O aplicativo em si não usa IA para funcionar. Nenhuma decisão sobre pagamento, cota ou resgate depende de um modelo: todas seguem regras fixas no contrato e no verificador.
```
