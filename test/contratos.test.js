import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { nomeDoErro } from '../src/rede.js'
import { celular, desafioLocal, idPix, novaConta, redeLocal } from './apoio.js'

let L, rede, F
before(async () => { L = await redeLocal(8601); rede = L.rede; F = rede.enderecos.fundo })
after(() => L.parar())

const fundo = (f, a) => rede.ler('FundoHorizonte', F, f, a)
const conta = (c, f, a) => rede.ler('Conta', c, f, a)
const comprar = (t, c, v) => rede.enviar('operador', 'FundoHorizonte', F, 'comprar', [idPix(t), c, v])
const falha = async (p, nome) => assert.equal(await p.then(() => 'PASSOU', nomeDoErro), nome)
const prazo = async (s = 300n) => (await rede.leitura.getBlock()).timestamp + s
async function autorizar(p, frase, extra) {
  const ate = await prazo(), n = await conta(p.conta, 'nonce')
  return [ate, p.celular.assinar(desafioLocal(rede, p.conta, n, ate, frase), extra)]
}
const resgatar = async (p, cotas, frase, extra) => rede.enviar('operador', 'Conta', p.conta, 'resgatar', [cotas, ...await autorizar(p, frase ?? await conta(p.conta, 'fraseResgate', [cotas]), extra)])

test('R$ 100 viram 10 cotas e o cofre recebe os mesmos R$ 100 na mesma transação', async () => {
  const p = await novaConta(rede)
  await comprar('T1', p.conta, 10000n)
  assert.equal(await fundo('balanceOf', [p.conta]), 1000n)
  assert.equal(await rede.ler('RealDeTeste', rede.enderecos.real, 'balanceOf', [F]), 10000n)
  await falha(comprar('T1', p.conta, 10000n), 'PagamentoJaProcessado')
  assert.equal(await fundo('balanceOf', [p.conta]), 1000n)
})

test('quem não é o operador não emite cota', async () => {
  const p = await novaConta(rede)
  await falha(rede.enviar('verificador', 'FundoHorizonte', F, 'comprar', [idPix('X'), p.conta, 1000n]), 'SemPermissao')
  await falha(comprar('T2', '0x000000000000000000000000000000000000dEaD', 1000n), 'ContaNaoHabilitada')
  await falha(comprar('T3', p.conta, 1005n), 'ValorInvalido')
  await falha(comprar('T4', p.conta, 500001n), 'ValorInvalido')
})

test('a frase em português sai do contrato e bate com os números executados', async () => {
  const p = await novaConta(rede)
  assert.equal(await conta(p.conta, 'fraseResgate', [123450n]), 'Resgatar 1.234,50 cotas e receber R$ 12.345,00 na minha conta de teste.')
  assert.equal(await conta(p.conta, 'fraseResgate', [100005n]), 'Resgatar 1.000,05 cotas e receber R$ 10.000,50 na minha conta de teste.')
})

test('tela mentirosa: assinar uma frase diferente da que será executada não funciona', async () => {
  const p = await novaConta(rede); await comprar('M1', p.conta, 50000n)
  const mentira = await conta(p.conta, 'fraseResgate', [100n])
  await falha(resgatar(p, 5000n, mentira), 'AutorizacaoInvalida')
  await falha(resgatar(p, 100n, undefined, { uv: false }), 'AutorizacaoInvalida') // sem biometria
  await falha(resgatar({ ...p, celular: celular() }, 100n), 'AutorizacaoInvalida') // outro celular
})

test('autorização vale uma vez só e vence', async () => {
  const p = await novaConta(rede); await comprar('U1', p.conta, 50000n)
  const a = await autorizar(p, await conta(p.conta, 'fraseResgate', [100n]))
  await rede.enviar('operador', 'Conta', p.conta, 'resgatar', [100n, ...a])
  await falha(rede.enviar('operador', 'Conta', p.conta, 'resgatar', [100n, ...a]), 'AutorizacaoInvalida')
  const b = await autorizar(p, await conta(p.conta, 'fraseResgate', [100n]))
  await L.avancar(400)
  await falha(rede.enviar('operador', 'Conta', p.conta, 'resgatar', [100n, ...b]), 'AutorizacaoVencida')
})

test('se o valor da cota muda depois da assinatura, a autorização antiga não vale', async () => {
  const p = await novaConta(rede); await comprar('V1', p.conta, 10000n)
  const a = await autorizar(p, await conta(p.conta, 'fraseResgate', [100n]))
  await falha(rede.enviar('gestor', 'FundoHorizonte', F, 'alterarPreco', [1100n, 0n]), 'SemLastro')
  await rede.enviar('gestor', 'FundoHorizonte', F, 'alterarPreco', [1100n, 1_000_000n])
  await falha(rede.enviar('operador', 'Conta', p.conta, 'resgatar', [100n, ...a]), 'AutorizacaoInvalida')
  await rede.enviar('gestor', 'FundoHorizonte', F, 'alterarPreco', [1000n, 0n])
})

test('limite diário segura o excesso e libera no dia seguinte; reduzir o limite exige biometria', async () => {
  const p = await novaConta(rede); await comprar('L1', p.conta, 300000n)
  await resgatar(p, 8000n)
  await falha(resgatar(p, 3000n), 'LimiteDiarioExcedido')
  await L.avancar(86400); await resgatar(p, 3000n)
  await rede.enviar('operador', 'Conta', p.conta, 'reduzirLimite', [20000n, ...await autorizar(p, await conta(p.conta, 'fraseLimite', [20000n]))])
  assert.equal(await conta(p.conta, 'limiteDiario'), 20000n)
})

test('resgate só é pago uma vez e queima cotas e reais juntos', async () => {
  const p = await novaConta(rede); await comprar('R1', p.conta, 10000n)
  await resgatar(p, 400n)
  const id = await fundo('totalResgates'), antes = await fundo('totalSupply')
  await falha(rede.enviar('operador', 'FundoHorizonte', F, 'confirmarPagamento', [id]), 'SemPermissao')
  await rede.enviar('verificador', 'FundoHorizonte', F, 'confirmarPagamento', [id])
  await falha(rede.enviar('verificador', 'FundoHorizonte', F, 'confirmarPagamento', [id]), 'ResgateNaoPendente')
  assert.equal(await fundo('totalSupply'), antes - 400n)
})

test('perdi o celular: 2 de 3 pessoas aprovam, há espera, e o celular antigo para de funcionar', async () => {
  const p = await novaConta(rede); await comprar('G1', p.conta, 10000n)
  const novo = celular()
  const frase = await conta(p.conta, 'fraseGuardiao', [novo.credencial, novo.x, novo.y])
  const voto = async (i, quem = p.guardioes[i]) => rede.enviar('operador', 'Conta', p.conta, 'aprovarRecuperacao', [i, novo.credencial, novo.x, novo.y, await quem.signMessage({ message: frase })])
  await falha(voto(0, p.guardioes[1]), 'GuardiaoInvalido')
  await voto(0); await falha(voto(0), 'GuardiaoInvalido')
  await falha(rede.enviar('operador', 'Conta', p.conta, 'concluirRecuperacao', []), 'RecuperacaoIndisponivel')
  await voto(2)
  await falha(rede.enviar('operador', 'Conta', p.conta, 'concluirRecuperacao', []), 'RecuperacaoIndisponivel')
  await L.avancar(20)
  await rede.enviar('operador', 'Conta', p.conta, 'concluirRecuperacao', [])
  await falha(resgatar(p, 100n), 'AutorizacaoInvalida')
  await resgatar({ ...p, celular: novo }, 100n)
  assert.equal(await rede.ler('Fabrica', rede.enderecos.fabrica, 'contaDe', [novo.credencial]), p.conta)
})

test('o dono cancela uma troca de celular que não pediu', async () => {
  const p = await novaConta(rede), ladrao = celular()
  for (const i of [0, 1]) {
    const frase = await conta(p.conta, 'fraseGuardiao', [ladrao.credencial, ladrao.x, ladrao.y])
    await rede.enviar('operador', 'Conta', p.conta, 'aprovarRecuperacao', [i, ladrao.credencial, ladrao.x, ladrao.y, await p.guardioes[i].signMessage({ message: frase })])
  }
  await rede.enviar('operador', 'Conta', p.conta, 'cancelarRecuperacao', await autorizar(p, await conta(p.conta, 'fraseCancelar')))
  await L.avancar(20)
  await falha(rede.enviar('operador', 'Conta', p.conta, 'concluirRecuperacao', []), 'RecuperacaoIndisponivel')
})

test('criar a mesma conta de novo devolve a mesma conta; credencial de outra pessoa é recusada', async () => {
  const p = await novaConta(rede)
  assert.equal((await novaConta(rede, p.celular, p.guardioes)).conta, p.conta)
  await falha(novaConta(rede, { ...celular(), credencial: p.celular.credencial }), 'CredencialEmUso')
})

test('invariante: depois de 60 operações sorteadas, toda cota continua com dinheiro no cofre', async () => {
  let s = 7; const sorteio = n => (s = (s * 48271) % 2147483647) % n
  const gente = []; for (let i = 0; i < 4; i++) gente.push(await novaConta(rede))
  const usados = []
  for (let i = 0; i < 60; i++) {
    const p = gente[sorteio(4)]
    try {
      const op = sorteio(4)
      if (op === 0) { const t = 'INV' + i; usados.push(t); await comprar(t, p.conta, BigInt(1 + sorteio(50)) * 1000n) }
      if (op === 1 && usados.length) await comprar(usados[sorteio(usados.length)], p.conta, 1000n) // repetido
      if (op === 2) await resgatar(p, BigInt(1 + sorteio(900)))
      if (op === 3) await rede.enviar('verificador', 'FundoHorizonte', F, 'confirmarPagamento', [BigInt(1 + sorteio(Number(await fundo('totalResgates')) + 1))])
    } catch (e) { assert.ok(nomeDoErro(e), e.message) } // só recusas previstas no contrato
    const cofre = await rede.ler('RealDeTeste', rede.enderecos.real, 'balanceOf', [F])
    assert.ok(cofre >= await fundo('valor', [await fundo('totalSupply')]), 'cofre menor que as cotas na operação ' + i)
    assert.equal(await fundo('lastreado'), true)
  }
})
