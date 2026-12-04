import { createHmac, timingSafeEqual } from 'node:crypto'

export const hmac = (chave, texto) => createHmac('sha256', chave).update(texto).digest('hex')
export function confere(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Dados que saem do servidor e voltam depois: a assinatura impede que alguém mude valor, conta ou validade. */
export function selar(chave, dados) {
  const corpo = Buffer.from(JSON.stringify(dados)).toString('base64url')
  return corpo + '.' + hmac(chave, corpo)
}
export function abrir(chave, selo) {
  const [corpo, assinatura] = String(selo ?? '').split('.')
  if (!corpo || !assinatura || !confere(hmac(chave, corpo), assinatura)) return null
  try { return JSON.parse(Buffer.from(corpo, 'base64url')) } catch { return null }
}

export class Recusa extends Error {
  constructor(status, codigo, mensagem) { super(mensagem); Object.assign(this, { status, codigo }) }
}
