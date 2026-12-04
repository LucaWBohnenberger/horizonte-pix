// Recebe o aviso do banco e entrega as cotas. A memória durável do "já processei" é o próprio contrato:
// reiniciar o servidor, repetir o aviso ou receber dois ao mesmo tempo não muda o resultado.
import { keccak256, toBytes } from 'viem'
import { abrir, confere, hmac, Recusa } from './cripto.js'
import { nomeDoErro, RedeIndisponivel } from './rede.js'
import { reais } from './pix.js'

const TOLERANCIA = 5 * 60
export const idNaRede = txid => keccak256(toBytes(txid))

export function criarEntrega({ rede, chaveCobranca, chaveWebhook }) {
  const F = () => rede.enderecos.fundo

  async function consultar(txid) {
    const c = await rede.ler('FundoHorizonte', F(), 'compra', [idNaRede(txid)])
    if (BigInt(c.conta) === 0n) return null
    return { txid, conta: c.conta, centavos: Number(c.centavos), cotas: Number(c.cotas), preco: Number(c.preco), quando: Number(c.quando) }
  }

  async function liquidar({ txid, conta, centavos }) {
    const feita = await consultar(txid)
    if (feita) return { ...feita, repetido: true }
    try {
      const { hash } = await rede.enviar('operador', 'FundoHorizonte', F(), 'comprar', [idNaRede(txid), conta, BigInt(centavos)])
      return { ...await consultar(txid), transacao: hash, repetido: false }
    } catch (e) {
      // Pode ter entrado na rede mesmo sem resposta, ou outro aviso chegou antes. Confere antes de qualquer nova tentativa.
      const registrada = await consultar(txid)
      if (registrada) return { ...registrada, repetido: true, reconciliado: true }
      if (nomeDoErro(e)) throw new Recusa(422, 'recusado_pelo_contrato', 'O contrato recusou esta entrega: ' + nomeDoErro(e))
      throw e
    }
  }

  async function receber(corpo, assinatura) {
    const [, t, v1] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(assinatura ?? '') ?? []
    if (!t || !confere(hmac(chaveWebhook, `${t}.${corpo}`), v1)) throw new Recusa(401, 'assinatura_invalida', 'Aviso recusado: não veio do banco.')
    if (Math.abs(Date.now() / 1000 - Number(t)) > TOLERANCIA) throw new Recusa(401, 'aviso_antigo', 'Aviso recusado: fora do horário.')
    let ev; try { ev = JSON.parse(corpo) } catch { throw new Recusa(400, 'formato_invalido', 'Aviso ilegível.') }
    const pix = ev.pix?.[0], cobranca = abrir(chaveCobranca, ev.cobranca)
    if (!pix || !cobranca || pix.txid !== cobranca.txid) throw new Recusa(422, 'cobranca_desconhecida', 'Aviso sem cobrança correspondente.')
    if (pix.status !== 'CONCLUIDA') return { status: 202, corpo: { estado: 'aguardando_pagamento', txid: pix.txid } }
    if (pix.valor !== reais(cobranca.centavos)) throw new Recusa(422, 'valor_divergente', 'O valor pago não é o da cobrança. Nenhuma cota foi emitida.')
    if (pix.horario > cobranca.venceEm) throw new Recusa(422, 'cobranca_vencida', 'Pagamento feito depois do vencimento. Nenhuma cota foi emitida.')
    try {
      return { status: 200, corpo: { estado: 'entregue', ...await liquidar(cobranca) } }
    } catch (e) {
      if (e instanceof RedeIndisponivel) return { status: 503, corpo: { estado: 'aguardando_rede', txid: pix.txid } } // o banco tenta de novo
      throw e
    }
  }

  return { consultar, liquidar, receber }
}
