// Do Pix ao recibo e do resgate ao pagamento, por HTTP, com servidores independentes disputando a mesma compra.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { criarApp, montarChaves, tratarHttp } from '../src/app.js'
import { criarRede, derivar } from '../src/rede.js'
import { rodarFalhas } from '../src/laboratorio.js'
import { celular, desafioLocal, guardioes, novaConta, redeLocal, SEGREDO } from './apoio.js'

let L, servidores = [], chaves = montarChaves(SEGREDO, derivar)
async function subir() {
  const rede = criarRede({ rede: 'local', segredo: SEGREDO, rpc: L.rpc, enderecos: L.rede.enderecos })
  let url; const app = criarApp({ rede, nomeRede: 'local', chaves, urlBase: () => url })
  const s = createServer((q, r) => tratarHttp(app, q, r)); await new Promise(ok => s.listen(0, '127.0.0.1', ok))
  url = `http://127.0.0.1:${s.address().port}`; servidores.push(s); return { url, app }
}
const pedir = async (url, corpo) => { const r = await fetch(url, corpo ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) } : {}); return { status: r.status, ...await r.json() } }
before(async () => { L = await redeLocal(8602) })
after(() => { servidores.forEach(s => { s.closeAllConnections(); s.close() }); L.parar() })

const abrirConta = async (url, c = celular(), g = guardioes()) => ({ celular: c, guardioes: g, ...await pedir(url + '/api/conta', { credencial: c.credencial, x: String(c.x), y: String(c.y), guardioes: g.map(a => a.address) }) })
const comprar = async (url, conta, centavos) => { const c = await pedir(url + '/api/cobranca', { conta, centavos }); return { c, r: await pedir(url + '/banco/pagar', { selo: c.selo }) } }
async function pedirResgate(url, p, cotas) {
  const d = await pedir(`${url}/api/resgate?conta=${p.conta}&cotas=${cotas}`)
  const a = p.celular.assinar(desafioLocal(L.rede, p.conta, BigInt(d.nonce), BigInt(d.prazo), d.frase))
  return { d, r: await pedir(url + '/api/resgate', { conta: p.conta, cotas, prazo: d.prazo, assinatura: { ...a, challengeIndex: Number(a.challengeIndex), typeIndex: Number(a.typeIndex) } }) }
}

test('jornada completa: entrar, pagar, receber, conferir, resgatar e ser pago', async () => {
  const { url } = await subir(), p = await abrirConta(url)
  const { c, r } = await comprar(url, p.conta, 10000)
  assert.equal(r.entregue, true); assert.equal(r.compra.cotas, 1000)
  const recibo = await pedir(`${url}/api/recibo?txid=${c.txid}`)
  assert.equal(recibo.pronto, true); assert.equal(recibo.centavos, 10000)
  const { d, r: pedido } = await pedirResgate(url, p, 500)
  assert.equal(d.frase, 'Resgatar 5,00 cotas e receber R$ 50,00 na minha conta de teste.')
  const pago = await pedir(url + '/custodia/pagar', { pedido: pedido.pedido })
  assert.equal(pago.estado, 'pago'); assert.ok(pago.conferencias.every(x => x.ok)); assert.equal(pago.conferencias.length, 5)
  const deNovo = await pedir(url + '/custodia/pagar', { pedido: pedido.pedido })
  assert.equal(deNovo.repetido, true); assert.equal(deNovo.ordem, pago.ordem)
  assert.equal((await pedir(`${url}/api/conta?conta=${p.conta}`)).cotas, 500)
})

test('sem pagamento não há recibo', async () => {
  const { url } = await subir(), p = await abrirConta(url)
  const c = await pedir(url + '/api/cobranca', { conta: p.conta, centavos: 2000 })
  assert.equal((await pedir(`${url}/api/recibo?txid=${c.txid}`)).pronto, false)
})

test('quatro servidores sem memória comum recebem o mesmo aviso: uma emissão só', async () => {
  const s = await Promise.all([1, 2, 3, 4].map(subir)), p = await abrirConta(s[0].url)
  const c = await pedir(s[0].url + '/api/cobranca', { conta: p.conta, centavos: 10000 })
  const r = await Promise.all(s.map(x => pedir(x.url + '/banco/pagar', { selo: c.selo })))
  assert.ok(r.every(x => x.entregue), JSON.stringify(r)); assert.equal(r.filter(x => !x.compra.repetido).length, 1)
  assert.equal((await pedir(`${s[0].url}/api/conta?conta=${p.conta}`)).cotas, 1000)
})

test('dois verificadores tentam pagar o mesmo resgate: uma ordem só', async () => {
  const a = await subir(), b = await subir(), p = await abrirConta(a.url); await comprar(a.url, p.conta, 10000)
  const { r } = await pedirResgate(a.url, p, 300)
  const x = await Promise.all([a, b, a, b].map(s => pedir(s.url + '/custodia/pagar', { pedido: r.pedido })))
  assert.ok(x.every(v => v.estado === 'pago' && v.ordem === x[0].ordem), JSON.stringify(x)); assert.equal(x.filter(v => !v.repetido).length, 1)
})

test('a custódia recusa transação que não é um resgate', async () => {
  const { url } = await subir(), p = await abrirConta(url), { r } = await comprar(url, p.conta, 1000)
  assert.equal((await pedir(url + '/custodia/pagar', { pedido: r.compra.transacao })).erro, 'sem_pedido')
  assert.equal((await pedir(url + '/custodia/pagar', { pedido: '0x' + '1'.repeat(64) })).erro, 'transacao_nao_encontrada')
})

test('cobrança alterada, pedidos tortos e limites', async () => {
  const { url } = await subir(), p = await abrirConta(url), c = await pedir(url + '/api/cobranca', { conta: p.conta, centavos: 1000 })
  const [corpo, ass] = c.selo.split('.'), d = JSON.parse(Buffer.from(corpo, 'base64url')); d.centavos = 500000
  assert.equal((await pedir(url + '/banco/pagar', { selo: Buffer.from(JSON.stringify(d)).toString('base64url') + '.' + ass })).erro, 'cobranca_invalida')
  for (const centavos of [0, -1000, 1e12, 1005, '1000', null]) assert.equal((await pedir(url + '/api/cobranca', { conta: p.conta, centavos })).status, 400)
  assert.equal((await pedir(url + '/api/cobranca', { conta: "0x' OR 1=1", centavos: 1000 })).status, 400)
  assert.equal((await fetch(url + '/webhook/pix', { method: 'POST', body: '{}' })).status, 401)
  assert.equal((await fetch(url + '/api/conta', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(9000) })).status, 413)
  const varias = await Promise.all(Array.from({ length: 130 }, () => pedir(url + '/api/recibo?txid=x')))
  assert.ok(varias.some(v => v.status === 429))
})

test('resgatar mais do que tem ou acima do limite não movimenta nada', async () => {
  const { url } = await subir(), p = await abrirConta(url); await comprar(url, p.conta, 200000)
  assert.equal((await pedirResgate(url, p, 15000)).r.erro, 'LimiteDiarioExcedido')
  const q = await abrirConta(url); await comprar(url, q.conta, 1000)
  assert.equal((await pedirResgate(url, q, 200)).r.erro, 'ERC20InsufficientBalance')
  assert.equal((await pedir(`${url}/api/conta?conta=${p.conta}`)).cotas, 20000)
})

test('os 10 casos de falha do laboratório', async () => {
  const p = await novaConta(L.rede), r = await rodarFalhas({ rede: L.rede, chaves, conta: p.conta, nomeRede: 'local' })
  assert.deepEqual(r.casos.filter(c => !c.ok), []); assert.equal(r.total, 10)
})

test('trocar de celular pelo site e cancelar uma troca indevida', async () => {
  const { url } = await subir(), p = await abrirConta(url), novo = celular()
  const confirmar = async i => { const { frase } = await pedir(`${url}/api/troca?conta=${p.conta}&credencial=${novo.credencial}&x=${novo.x}&y=${novo.y}`); return pedir(url + '/api/troca/confirmar', { conta: p.conta, i, credencial: novo.credencial, x: String(novo.x), y: String(novo.y), assinatura: await p.guardioes[i].signMessage({ message: frase }) }) }
  await confirmar(0); assert.equal((await confirmar(1)).recuperacao.votos, 2)
  const d = await pedir(`${url}/api/troca/cancelar?conta=${p.conta}`), a = p.celular.assinar(desafioLocal(L.rede, p.conta, BigInt(d.nonce), BigInt(d.prazo), d.frase))
  assert.equal((await pedir(url + '/api/troca/cancelar', { conta: p.conta, prazo: d.prazo, assinatura: { ...a, challengeIndex: Number(a.challengeIndex), typeIndex: Number(a.typeIndex) } })).recuperacao, null)
  await confirmar(1); await confirmar(2); await L.avancar(20)
  assert.equal((await pedir(url + '/api/troca/concluir', { conta: p.conta })).conta, p.conta)
  assert.equal((await pedir(`${url}/api/conta?credencial=${novo.credencial}`)).conta, p.conta)
})
