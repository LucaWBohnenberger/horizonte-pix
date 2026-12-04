// Banco de mentira. Faz o papel do provedor Pix: cria a cobrança, "recebe" o pagamento e avisa por webhook.
// Os nomes dos campos seguem a API Pix do Banco Central (txid, valor.original, endToEndId, calendario). Nada aqui toca o Pix real.
import { randomBytes } from 'node:crypto'
import { abrir, hmac, Recusa, selar } from './cripto.js'

export const VALIDADE = 10 * 60 // segundos
const agora = () => Math.floor(Date.now() / 1000)
export const reais = c => (c / 100).toFixed(2)

export function criarBanco({ chaveCobranca, chaveWebhook, entregar }) {
  function criarCobranca({ conta, centavos, validade = VALIDADE }) {
    const txid = 'DEMO' + randomBytes(14).toString('hex').toUpperCase()
    const dados = { txid, conta, centavos, criadaEm: agora(), venceEm: agora() + validade }
    return { ...dados, status: 'ATIVA', selo: selar(chaveCobranca, dados), copiaECola: `PIX-DE-TESTE|${txid}|${reais(centavos)}|SEM-VALOR` }
  }

  /** Assinatura no estilo "t=...,v1=...": cobre o horário e o corpo inteiro. */
  const assinar = (corpo, t = agora()) => `t=${t},v1=${hmac(chaveWebhook, `${t}.${corpo}`)}`

  function evento(selo, mudancas = {}) {
    const c = abrir(chaveCobranca, selo)
    if (!c) throw new Recusa(400, 'cobranca_invalida', 'Essa cobrança não é válida.')
    // O mesmo txid gera sempre o mesmo evento: uma cobrança paga duas vezes continua sendo um pagamento.
    return { id: 'evt_' + c.txid, pix: [{ endToEndId: 'E00000000DEMO' + hmac(chaveCobranca, c.txid).slice(0, 19).toUpperCase(), txid: c.txid, valor: reais(c.centavos), status: 'CONCLUIDA', horario: agora(), ...mudancas }], cobranca: selo }
  }

  /** Avisa o webhook. Se a resposta não for definitiva, tenta de novo, como um provedor real. */
  async function avisar(ev, { tentativas = 4, espera = 700, cabecalho } = {}) {
    const historico = []
    for (let i = 0; i < tentativas; i++) {
      if (i) await new Promise(r => setTimeout(r, espera * i))
      const corpo = JSON.stringify(ev)
      let r
      try { r = await entregar(corpo, cabecalho ?? assinar(corpo)) } catch { r = { status: 0, corpo: { erro: 'sem_resposta' } } }
      historico.push(r)
      if (r.status >= 200 && r.status < 500 && r.status !== 429) break
    }
    return historico
  }

  /** O comprovante guarda o horário do pagamento: se a rede demorar, a entrega ainda acontece depois do vencimento da cobrança. */
  async function pagar(selo, comprovante) {
    const c = abrir(chaveCobranca, selo), antes = comprovante && abrir(chaveCobranca, comprovante)
    if (!c) throw new Recusa(400, 'cobranca_invalida', 'Essa cobrança não é válida.')
    const horario = antes?.pagoDe === c.txid ? antes.horario : agora()
    if (horario > c.venceEm) throw new Recusa(410, 'cobranca_vencida', 'Essa cobrança venceu. Nada foi pago. Gere uma nova.')
    const tentativas = await avisar(evento(selo, { horario }))
    return { pago: true, comprovante: selar(chaveCobranca, { pagoDe: c.txid, horario }), tentativas: tentativas.length, aviso: tentativas.at(-1) }
  }

  return { criarCobranca, evento, assinar, avisar, pagar }
}
