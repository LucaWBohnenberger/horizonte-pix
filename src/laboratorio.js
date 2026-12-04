// Roda os casos de falha de verdade, contra os mesmos componentes do site. Usado pela página "Provas" e pelos testes.
import { criarEntrega } from './entrega.js'
import { criarBanco } from './pix.js'
import { criarRede } from './rede.js'

export async function rodarFalhas({ rede, chaves, conta, nomeRede }) {
  const entrega = criarEntrega({ rede, ...chaves })
  const ligar = alvo => criarBanco({ ...chaves, entregar: async (corpo, ass) => {
    try { return await alvo().receber(corpo, ass) } catch (e) { if (e.status) return { status: e.status, corpo: { erro: e.codigo } }; throw e }
  } })
  const banco = ligar(() => entrega)
  const saldo = async () => Number(await rede.ler('FundoHorizonte', rede.enderecos.fundo, 'balanceOf', [conta]))
  const casos = []
  async function caso(nome, porque, esperado, f) {
    const antes = await saldo(), t = Date.now()
    let obtido; try { obtido = await f() } catch (e) { obtido = 'erro: ' + e.message.slice(0, 80) }
    const emitidas = await saldo() - antes
    casos.push({ nome, porque, resposta: obtido, cotas: emitidas / 100, cotasEsperadas: esperado.cotas, ok: emitidas === esperado.cotas * 100 && esperado.resposta.test(obtido), ms: Date.now() - t })
  }
  const nova = (validade) => banco.criarCobranca({ conta, centavos: 1000, validade })
  const ultimo = h => { const r = h.at(-1); return r.corpo.erro ?? r.corpo.estado + (r.corpo.repetido ? ' (já estava feito)' : '') }

  const c1 = nova()
  await caso('Pagamento normal', 'Serve de base para os outros.', { cotas: 1, resposta: /^entregue$/ }, async () => ultimo(await banco.avisar(banco.evento(c1.selo))))
  await caso('O banco avisa de novo', 'Bancos repetem avisos. A compra não pode repetir.', { cotas: 0, resposta: /já estava feito/ }, async () => ultimo(await banco.avisar(banco.evento(c1.selo))))
  await caso('Servidor reiniciado e aviso repetido', 'A memória do servidor some. A do contrato não.', { cotas: 0, resposta: /já estava feito/ }, async () => {
    const outro = criarEntrega({ rede, ...chaves }); return ultimo(await ligar(() => outro).avisar(banco.evento(c1.selo)))
  })
  await caso('Cinco avisos ao mesmo tempo', 'Cinco servidores tentam entregar a mesma compra.', { cotas: 1, resposta: /^5 entregues, 1 nova/ }, async () => {
    const c = nova(), r = await Promise.all([1, 2, 3, 4, 5].map(() => banco.avisar(banco.evento(c.selo))))
    const fim = r.map(h => h.at(-1).corpo); return `${fim.filter(x => x.estado === 'entregue').length} entregues, ${fim.filter(x => x.repetido === false).length} nova`
  })
  await caso('Aviso falso', 'Alguém finge ser o banco.', { cotas: 0, resposta: /assinatura_invalida/ }, async () => ultimo(await banco.avisar(banco.evento(nova().selo), { cabecalho: `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}` })))
  await caso('Valor pago diferente', 'Cobrança de R$ 10, aviso de R$ 1.', { cotas: 0, resposta: /valor_divergente/ }, async () => ultimo(await banco.avisar(banco.evento(nova().selo, { valor: '1.00' }))))
  await caso('Pagamento ainda não confirmado', 'Pix iniciado não é Pix pago.', { cotas: 0, resposta: /aguardando_pagamento/ }, async () => ultimo(await banco.avisar(banco.evento(nova().selo, { status: 'EM_PROCESSAMENTO' }))))
  await caso('Cobrança vencida', 'Pagou depois do prazo.', { cotas: 0, resposta: /cobranca_vencida/ }, async () => ultimo(await banco.avisar(banco.evento(nova(-5).selo))))
  const c2 = nova()
  await caso('Rede fora do ar', 'O dinheiro entrou, mas a rede caiu. Nada de sucesso falso.', { cotas: 0, resposta: /aguardando_rede/ }, async () => {
    const fora = criarRede({ rede: nomeRede, segredo: 'sem-uso', enderecos: rede.enderecos, rpc: 'http://127.0.0.1:9' })
    const parada = criarEntrega({ rede: fora, ...chaves }); return ultimo(await ligar(() => parada).avisar(banco.evento(c2.selo), { tentativas: 2, espera: 50 }))
  })
  await caso('A rede volta', 'O mesmo aviso chega de novo e a compra é concluída.', { cotas: 1, resposta: /^entregue$/ }, async () => ultimo(await banco.avisar(banco.evento(c2.selo))))
  return { casos, passaram: casos.filter(c => c.ok).length, total: casos.length }
}
