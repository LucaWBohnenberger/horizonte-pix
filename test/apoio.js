import { spawn } from 'node:child_process'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { bytesToHex, encodeAbiParameters, keccak256, toBytes } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { criarRede } from '../src/rede.js'

export const SEGREDO = 'segredo-somente-para-testes-locais'
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n

export async function redeLocal(porta) {
  const no = spawn('node_modules/.bin/anvil', ['--port', String(porta), '--silent', '--gas-limit', '60000000'], { stdio: 'ignore' })
  const rpc = `http://127.0.0.1:${porta}`
  const pedir = (method, params = []) => fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }).then(r => r.json())
  for (let i = 0; i < 100; i++) { try { await pedir('eth_chainId'); break } catch { await new Promise(r => setTimeout(r, 200)) } }
  const rede = criarRede({ rede: 'local', segredo: SEGREDO, rpc })
  for (const c of Object.values(rede.contas)) await pedir('anvil_setBalance', [c.address, '0x56bc75e2d63100000'])
  await rede.implantar()
  return { rede, rpc, pedir, avancar: async s => { await pedir('evm_increaseTime', [s]); await pedir('evm_mine') }, parar: () => new Promise(ok => { no.once('exit', ok); no.kill() }) }
}

/** Celular de mentira: assina no mesmo formato de uma passkey real. */
export function celular() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = publicKey.export({ format: 'jwk' })
  const num = b => BigInt('0x' + Buffer.from(b, 'base64url').toString('hex'))
  return {
    credencial: bytesToHex(randomBytes(32)), x: num(jwk.x), y: num(jwk.y),
    assinar(desafio, { uv = true } = {}) {
      const authenticatorData = Buffer.concat([createHash('sha256').update('localhost').digest(), Buffer.from([uv ? 5 : 1, 0, 0, 0, 0])])
      const clientDataJSON = JSON.stringify({ type: 'webauthn.get', challenge: Buffer.from(desafio.slice(2), 'hex').toString('base64url'), origin: 'http://localhost', crossOrigin: false })
      const sig = sign('sha256', Buffer.concat([authenticatorData, createHash('sha256').update(clientDataJSON).digest()]), { key: privateKey, dsaEncoding: 'ieee-p1363' })
      let s = BigInt('0x' + sig.subarray(32).toString('hex')); if (s > N / 2n) s = N - s
      return { r: '0x' + sig.subarray(0, 32).toString('hex'), s: '0x' + s.toString(16).padStart(64, '0'), challengeIndex: BigInt(clientDataJSON.indexOf('"challenge"')), typeIndex: BigInt(clientDataJSON.indexOf('"type"')), authenticatorData: bytesToHex(authenticatorData), clientDataJSON }
    },
  }
}

export const guardioes = () => [0, 1, 2].map(() => privateKeyToAccount(generatePrivateKey()))
export const idPix = t => keccak256(toBytes(t))
export const desafioLocal = (rede, conta, nonce, prazo, frase) => keccak256(encodeAbiParameters(['uint256', 'address', 'uint256', 'uint256', 'bytes32'].map(type => ({ type })), [BigInt(rede.info.id), conta, nonce, prazo, keccak256(toBytes(frase))]))

export async function novaConta(rede, c = celular(), g = guardioes()) {
  await rede.enviar('operador', 'Fabrica', rede.enderecos.fabrica, 'criar', [c.credencial, c.x, c.y, g.map(a => a.address)])
  return { celular: c, guardioes: g, conta: await rede.ler('Fabrica', rede.enderecos.fabrica, 'contaDe', [c.credencial]) }
}
