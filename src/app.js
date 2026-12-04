import { randomBytes } from 'node:crypto'
import { getAddress, isAddress, isHex, keccak256, toBytes } from 'viem'
import { Recusa } from './cripto.js'
import { nomeDoErro, RedeIndisponivel } from './rede.js'
import { criarBanco } from './pix.js'
import { criarEntrega } from './entrega.js'
import { criarCustodia } from './custodia.js'
import { rodarFalhas } from './laboratorio.js'

const MENSAGENS = { // o que a pessoa lê quando o contrato recusa
  AutorizacaoInvalida: 'A autorização não confere com o que foi mostrado. Nada foi movimentado.',
  AutorizacaoVencida: 'A autorização venceu. Tente de novo.',
  LimiteDiarioExcedido: 'Isso passa do seu limite de resgate por dia.',
  ERC20InsufficientBalance: 'Você não tem tantas cotas.',
  RecuperacaoIndisponivel: 'A troca de celular ainda não pode ser concluída.',
  GuardiaoInvalido: 'Essa confirmação não veio de uma das suas pessoas de confiança.',
  CredencialEmUso: 'Esse acesso já pertence a outra conta.',
}
const LIMITES = { '/api/laboratorio': [4, 60], '/api/conta': [60, 60], padrao: [120, 60] }

export function criarApp({ rede, chaves, nomeRede, urlBase }) {
  const F = () => rede.enderecos.fundo
  const entrega = criarEntrega({ rede, ...chaves })
  const custodia = criarCustodia({ rede })
  const banco = criarBanco({ ...chaves, entregar: async (corpo, assinatura) => { // HTTP de verdade, como um provedor externo
    const r = await fetch(urlBase() + '/webhook/pix', { method: 'POST', headers: { 'content-type': 'application/json', 'x-pix-assinatura': assinatura }, body: corpo, signal: AbortSignal.timeout(45_000) })
    return { status: r.status, corpo: await r.json() }
  } })

  const exigir = (ok, msg = 'Pedido incompleto.') => { if (!ok) throw new Recusa(400, 'pedido_invalido', msg) }
  const endereco = v => { exigir(typeof v === 'string' && isAddress(v)); return getAddress(v) }
  const h32 = v => { exigir(isHex(v) && v.length === 66); return v }
  const inteiro = (v, min, max) => { exigir(Number.isSafeInteger(v) && v >= min && v <= max, 'Valor fora do permitido.'); return BigInt(v) }
  const coord = v => { exigir(typeof v === 'string' && /^\d{1,78}$/.test(v)); return BigInt(v) }
  const contaReal = async v => { const c = endereco(v); if (!await rede.ler('Fabrica', rede.enderecos.fabrica, 'criada', [c])) throw new Recusa(404, 'conta_nao_encontrada', 'Não encontrei essa conta.'); return c }
  const assinatura = a => {
    exigir(a && isHex(a.authenticatorData) && a.authenticatorData.length < 1200 && typeof a.clientDataJSON === 'string' && a.clientDataJSON.length < 1200)
    return { r: h32(a.r), s: h32(a.s), challengeIndex: inteiro(a.challengeIndex, 0, 1200), typeIndex: inteiro(a.typeIndex, 0, 1200), authenticatorData: a.authenticatorData, clientDataJSON: a.clientDataJSON }
  }
  const link = h => h && rede.explorar('tx', h)

  async function estado(conta) {
    const C = (f, a) => rede.ler('Conta', conta, f, a), Fu = (f, a) => rede.ler('FundoHorizonte', F(), f, a)
    const [cotas, preco, limite, rec, dia, gasto, bloco] = await Promise.all([Fu('balanceOf', [conta]), Fu('preco'), C('limiteDiario'), C('recuperacao'), C('diaDoGasto'), C('gastoNoDia'), rede.leitura.getBlock()])
    const usado = BigInt(dia) === bloco.timestamp / 86400n ? gasto : 0n
    return { conta, cotas: Number(cotas), preco: Number(preco), centavos: Number(cotas * preco / 100n), limiteDiario: Number(limite), disponivelHoje: Number(limite > usado ? limite - usado : 0n), recuperacao: rec[5] ? { votos: rec[5], faltam: rec[3] ? Math.max(0, Number(rec[3] - bloco.timestamp)) : null } : null, conferir: rede.explorar('address', conta) }
  }

  const rotas = {
    'GET /api/saude': async () => ({ rede: rede.info.nome, bloco: Number(await rede.leitura.getBlockNumber()), contratos: rede.enderecos, explorador: rede.info.explorador, lastreado: await rede.ler('FundoHorizonte', F(), 'lastreado'), cotasEmitidas: Number(await rede.ler('FundoHorizonte', F(), 'totalSupply')), cofre: Number(await rede.ler('RealDeTeste', rede.enderecos.real, 'balanceOf', [F()])) }),

    'POST /api/conta': async ({ credencial, x, y, guardioes }) => {
      exigir(Array.isArray(guardioes) && guardioes.length === 3)
      const cred = h32(credencial)
      await rede.enviar('operador', 'Fabrica', rede.enderecos.fabrica, 'criar', [cred, coord(x), coord(y), guardioes.map(endereco)])
      return estado(await rede.ler('Fabrica', rede.enderecos.fabrica, 'contaDe', [cred]))
    },
    'GET /api/conta': async (_, q) => {
      const conta = q.get('credencial') ? await rede.ler('Fabrica', rede.enderecos.fabrica, 'contaDe', [h32(q.get('credencial'))]) : q.get('conta')
      if (!conta || /^0x0+$/.test(conta)) throw new Recusa(404, 'conta_nao_encontrada', 'Não encontrei uma conta com esse acesso.')
      return estado(await contaReal(conta))
    },

    'POST /api/cobranca': async ({ conta, centavos }) => {
      const preco = Number(await rede.ler('FundoHorizonte', F(), 'preco'))
      inteiro(centavos, 1000, 500_000); exigir(centavos * 100 % preco === 0, 'Escolha um valor que dê cotas exatas.')
      return { ...banco.criarCobranca({ conta: await contaReal(conta), centavos }), cotas: centavos * 100 / preco, preco }
    },
    'POST /banco/pagar': async ({ selo, comprovante }) => {
      const r = await banco.pagar(selo, comprovante)
      const { status, corpo } = r.aviso
      if (status >= 400 && status < 500) throw new Recusa(422, corpo.erro ?? 'recusado', corpo.mensagem ?? 'A compra foi recusada.')
      return { pago: true, comprovante: r.comprovante, avisos: r.tentativas, entregue: status === 200, ...(status === 200 ? { compra: corpo, conferir: link(corpo.transacao) } : {}) }
    },
    // O recibo só existe se a compra está na rede. A tela de sucesso depende desta resposta.
    'GET /api/recibo': async (_, q) => {
      exigir(/^DEMO[0-9A-F]{28}$/.test(q.get('txid') ?? ''))
      const c = await entrega.consultar(q.get('txid'))
      return c ? { pronto: true, ...c, rede: rede.info.nome } : { pronto: false }
    },

    'GET /api/resgate': async (_, q) => {
      const conta = await contaReal(q.get('conta')), cotas = inteiro(Number(q.get('cotas')), 1, 1e9)
      const [frase, nonce, bloco, valor] = await Promise.all([rede.ler('Conta', conta, 'fraseResgate', [cotas]), rede.ler('Conta', conta, 'nonce'), rede.leitura.getBlock(), rede.ler('FundoHorizonte', F(), 'valor', [cotas])])
      return { frase, centavos: Number(valor), nonce: String(nonce), prazo: String(bloco.timestamp + 300n), rede: rede.info.id }
    },
    'POST /api/resgate': async ({ conta, cotas, prazo, assinatura: a }) => {
      const { hash } = await rede.enviar('operador', 'Conta', await contaReal(conta), 'resgatar', [inteiro(cotas, 1, 1e9), coord(prazo), assinatura(a)])
      return { pedido: hash, conferir: link(hash) }
    },
    'POST /custodia/pagar': async ({ pedido }) => { const r = await custodia.pagarResgate(h32(pedido)); return { ...r, conferir: link(r.pagamento) } },

    'GET /api/troca': async (_, q) => ({ frase: await rede.ler('Conta', await contaReal(q.get('conta')), 'fraseGuardiao', [h32(q.get('credencial')), coord(q.get('x')), coord(q.get('y'))]) }),
    'POST /api/troca/confirmar': async ({ conta, i, credencial, x, y, assinatura: s }) => {
      exigir(isHex(s) && s.length === 132)
      const c = await contaReal(conta)
      await rede.enviar('operador', 'Conta', c, 'aprovarRecuperacao', [Number(inteiro(i, 0, 2)), h32(credencial), coord(x), coord(y), s])
      return estado(c)
    },
    'GET /api/troca/cancelar': async (_, q) => {
      const conta = await contaReal(q.get('conta')), [frase, nonce, bloco] = await Promise.all([rede.ler('Conta', conta, 'fraseCancelar'), rede.ler('Conta', conta, 'nonce'), rede.leitura.getBlock()])
      return { frase, nonce: String(nonce), prazo: String(bloco.timestamp + 300n), rede: rede.info.id }
    },
    'POST /api/troca/cancelar': async ({ conta, prazo, assinatura: a }) => { const c = await contaReal(conta); await rede.enviar('operador', 'Conta', c, 'cancelarRecuperacao', [coord(prazo), assinatura(a)]); return estado(c) },
    'POST /api/troca/concluir': async ({ conta }) => { const c = await contaReal(conta); await rede.enviar('operador', 'Conta', c, 'concluirRecuperacao', []); return estado(c) },

    'POST /api/laboratorio': async () => {
      const cred = '0x' + randomBytes(32).toString('hex') // conta descartável, sem dono
      const g = ['a', 'b', 'c'].map(l => getAddress('0x' + keccak256(toBytes(cred + l)).slice(26)))
      await rede.enviar('operador', 'Fabrica', rede.enderecos.fabrica, 'criar', [cred, 1n, 1n, g])
      const conta = await rede.ler('Fabrica', rede.enderecos.fabrica, 'contaDe', [cred])
      return { ...await rodarFalhas({ rede, chaves, conta, nomeRede }), rede: rede.info.nome, conferir: rede.explorar('address', conta) }
    },
  }

  const janelas = new Map()
  function segurar(ip, caminho) {
    const [max, seg] = LIMITES[caminho] ?? LIMITES.padrao, agora = Date.now(), k = ip + (LIMITES[caminho] ? caminho : '')
    const usos = (janelas.get(k) ?? []).filter(t => agora - t < seg * 1000)
    if (usos.length >= max) throw new Recusa(429, 'muitas_tentativas', 'Muitas tentativas seguidas. Espere um minuto.')
    usos.push(agora); janelas.set(k, usos)
    if (janelas.size > 5000) janelas.clear()
  }

  /** Trata um pedido e devolve { status, corpo }. Não depende de framework. */
  async function atender({ metodo, url, corpo = '', cabecalhos = {}, ip = 'local' }) {
    const u = new URL(url, 'http://x')
    try {
      if (corpo.length > 8192) throw new Recusa(413, 'grande_demais', 'Pedido grande demais.')
      if (metodo === 'POST' && u.pathname === '/webhook/pix') { // autenticado por assinatura, sem limite por IP
        const r = await entrega.receber(corpo, cabecalhos['x-pix-assinatura']); return r
      }
      const rota = rotas[`${metodo} ${u.pathname}`]
      if (!rota) throw new Recusa(404, 'nao_encontrado', 'Não encontrei isso.')
      segurar(ip, u.pathname)
      let dados = {}
      if (metodo === 'POST') {
        if (!/^application\/json/.test(cabecalhos['content-type'] ?? '')) throw new Recusa(415, 'formato_invalido', 'Formato não aceito.')
        try { dados = JSON.parse(corpo || '{}') } catch { dados = null }
        exigir(dados && typeof dados === 'object' && !Array.isArray(dados))
      }
      return { status: 200, corpo: await rota(dados, u.searchParams) }
    } catch (e) {
      if (e instanceof Recusa) return { status: e.status, corpo: { erro: e.codigo, mensagem: e.message } }
      const nome = nomeDoErro(e)
      if (nome) return { status: 422, corpo: { erro: nome, mensagem: MENSAGENS[nome] ?? 'O pedido foi recusado. Nada foi movimentado.' } }
      if (e instanceof RedeIndisponivel) { console.error('rede', e.message); return { status: 503, corpo: { erro: 'rede_indisponivel', mensagem: 'O registro das cotas está fora do ar agora. Nada se perdeu. Tente de novo em instantes.' } } }
      console.error(e); return { status: 500, corpo: { erro: 'falha', mensagem: 'Algo deu errado do nosso lado. Nada foi movimentado sem registro.' } }
    }
  }
  return { atender, banco, entrega, custodia }
}

/** Usado pelo servidor local e pela função na nuvem. */
export const montarChaves = (segredo, derivar) => ({ chaveCobranca: derivar(segredo, 'cobranca'), chaveWebhook: derivar(segredo, 'webhook') })
export async function tratarHttp(app, req, res) {
  let corpo = ''
  const ip = process.env.VERCEL ? String(req.headers['x-real-ip'] ?? '') : req.socket.remoteAddress
  if (req.method === 'POST') {
    for await (const p of req) if (corpo.length <= 8192) corpo += p // o excesso é descartado e o pedido, recusado
    if (!corpo) try { if (req.body) corpo = typeof req.body === 'string' ? req.body : JSON.stringify(req.body) } catch { corpo = '{' } // nuvem que já leu o corpo
  }
  const r = await app.atender({ metodo: req.method, url: req.url, corpo, cabecalhos: req.headers, ip })
  res.writeHead(r.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
  res.end(JSON.stringify(r.corpo))
}
