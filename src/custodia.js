// Ponte com o dinheiro fora da blockchain. O pagamento de um resgate só sai se TODAS as conferências passarem,
// e todas são feitas lendo a rede. Este serviço não confia no site, só na transação.
import { parseEventLogs } from 'viem'
import { abi, nomeDoErro, RedeIndisponivel } from './rede.js'
import { Recusa } from './cripto.js'

const br = c => (Number(c) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })
export function criarCustodia({ rede }) {
  const ler = (f, a, extra) => rede.ler('FundoHorizonte', rede.enderecos.fundo, f, a, extra)
  const igual = (a, b) => a?.toLowerCase() === b?.toLowerCase()

  async function pagarResgate(transacao) {
    const { fundo, fabrica, real } = rede.enderecos
    let recibo
    try { recibo = await rede.leitura.getTransactionReceipt({ hash: transacao }) }
    catch (e) { if (e.name === 'TransactionReceiptNotFoundError') throw new Recusa(404, 'transacao_nao_encontrada', 'Não encontrei esse pedido de resgate.'); throw new RedeIndisponivel(e.message) }

    const pedidos = parseEventLogs({ abi: abi.FundoHorizonte, logs: recibo.logs.filter(l => igual(l.address, fundo)), eventName: 'ResgatePedido' })
    if (recibo.status !== 'success' || pedidos.length !== 1) throw new Recusa(422, 'sem_pedido', 'Essa transação não contém um pedido de resgate válido.')
    const p = pedidos[0].args
    const conferencias = [{ o_que: 'O pedido está no registro oficial', ok: true, prova: `Pedido nº ${p.id}` }]
    const conferir = (o_que, ok, prova) => conferencias.push({ o_que, ok: Boolean(ok), prova })

    const [criada, elegivel, preco, r, cofre] = await Promise.all([
      rede.ler('Fabrica', fabrica, 'criada', [p.conta]), ler('elegivel', [p.conta]),
      ler('preco', [], { blockNumber: recibo.blockNumber }), ler('resgate', [p.id]), rede.ler('RealDeTeste', real, 'balanceOf', [fundo]),
    ])
    const fraseCerta = criada && await rede.ler('Conta', p.conta, 'fraseResgate', [p.cotas], { blockNumber: recibo.blockNumber })
    const frases = parseEventLogs({ abi: abi.Conta, logs: recibo.logs.filter(l => igual(l.address, p.conta)), eventName: 'Autorizado' })
    conferir('Quem autorizou é o dono das cotas', criada && frases.length === 1 && frases[0].args.frase === fraseCerta && igual(r.conta, p.conta), frases[0]?.args.frase ?? 'sem autorização')
    conferir('O cadastro da pessoa está habilitado', elegivel, p.conta)
    conferir('O valor usou o preço da cota vigente', p.preco === preco && p.centavos === p.cotas * preco / 100n, `${br(p.cotas)} cotas × R$ ${br(preco)} = R$ ${br(p.centavos)}`)
    conferir('Há dinheiro no cofre', cofre >= p.centavos || r.estado === 2, `R$ ${br(cofre)} no cofre`)

    const ordem = await ler('ordemDoResgate', [p.id])
    const base = { id: Number(p.id), conta: p.conta, cotas: Number(p.cotas), centavos: Number(p.centavos), ordem, pedido: transacao, conferencias }
    if (conferencias.some(c => !c.ok)) return { ...base, estado: 'retido' }
    if (r.estado === 2) return { ...base, estado: 'pago', repetido: true }
    try {
      // Ordem sempre igual para o mesmo pedido: o banco simulado reconhece a repetição e não paga de novo.
      const { hash } = await rede.enviar('verificador', 'FundoHorizonte', fundo, 'confirmarPagamento', [p.id])
      return { ...base, estado: 'pago', repetido: false, pagamento: hash }
    } catch (e) {
      const depois = await ler('resgate', [p.id])
      if (depois.estado === 2) return { ...base, estado: 'pago', repetido: true }
      if (nomeDoErro(e)) return { ...base, estado: 'retido' }
      throw e
    }
  }
  return { pagarResgate }
}
