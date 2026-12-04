// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {WebAuthn} from "@openzeppelin/contracts/utils/cryptography/WebAuthn.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {FundoHorizonte} from "./FundoHorizonte.sol";
import {Texto} from "./Texto.sol";

/// Conta controlada pela biometria (passkey) da pessoa. Ninguém mais tem chave: nem o site, nem o gestor.
/// Quem envia a transação paga a taxa de rede, mas não consegue mudar nada do que foi autorizado.
///
/// A frase em português é montada AQUI, a partir dos números que serão executados, e é ela que entra na
/// assinatura. Se uma tela mostrar uma frase diferente, a assinatura não confere e nada acontece.
contract Conta {
    using Strings for uint256;

    struct Recuperacao { uint256 x; uint256 y; bytes32 credencial; uint64 liberaEm; uint8 aprovacoes; uint8 votos; }

    uint8 public constant GUARDIOES_NECESSARIOS = 2;

    FundoHorizonte public fundo;
    address public fabrica;
    uint256 public x;
    uint256 public y;
    uint256 public nonce;
    uint256 public limiteDiario; // centavos
    uint64 public esperaRecuperacao; // segundos
    uint64 public diaDoGasto;
    uint128 public gastoNoDia;
    address[3] public guardioes;
    Recuperacao public recuperacao;

    event Autorizado(uint256 indexed nonce, string frase);
    event RecuperacaoAprovada(address indexed guardiao, uint256 votos, uint256 liberaEm);
    event RecuperacaoCancelada();
    event AcessoRecuperado(bytes32 credencial);

    error JaIniciada();
    error AutorizacaoInvalida();
    error AutorizacaoVencida();
    error LimiteDiarioExcedido(uint256 disponivel);
    error GuardiaoInvalido();
    error RecuperacaoIndisponivel();

    constructor() {
        fabrica = address(1); // trava o modelo
    }

    function iniciar(FundoHorizonte fundo_, uint256 x_, uint256 y_, address[3] calldata guardioes_, uint256 limite_, uint64 espera_) external {
        if (fabrica != address(0)) revert JaIniciada();
        if (guardioes_[0] == address(0) || guardioes_[1] == address(0) || guardioes_[2] == address(0)
            || guardioes_[0] == guardioes_[1] || guardioes_[0] == guardioes_[2] || guardioes_[1] == guardioes_[2]) revert GuardiaoInvalido();
        fabrica = msg.sender;
        (fundo, x, y, guardioes, limiteDiario, esperaRecuperacao) = (fundo_, x_, y_, guardioes_, limite_, espera_);
    }

    // ---------- o que a pessoa lê e autoriza ----------

    function fraseResgate(uint256 cotas) public view returns (string memory) {
        return string.concat("Resgatar ", Texto.decimal(cotas), " cotas e receber ", Texto.reais(fundo.valor(cotas)), " na minha conta de teste.");
    }

    function fraseLimite(uint256 centavos) public pure returns (string memory) {
        return string.concat("Reduzir meu limite de resgate para ", Texto.reais(centavos), " por dia.");
    }

    function fraseCancelar() public pure returns (string memory) {
        return "Cancelar a troca de celular que foi pedida na minha conta.";
    }

    /// O desafio que o celular assina: frase + conta + rede + número do pedido + validade.
    function desafio(string memory frase, uint256 prazo) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), nonce, prazo, keccak256(bytes(frase))));
    }

    // ---------- ações da pessoa ----------

    function resgatar(uint256 cotas, uint256 prazo, WebAuthn.WebAuthnAuth calldata a) external returns (uint256 id) {
        _autorizar(fraseResgate(cotas), prazo, a);
        uint256 centavos = fundo.valor(cotas);
        uint64 hoje = uint64(block.timestamp / 1 days);
        if (hoje != diaDoGasto) (diaDoGasto, gastoNoDia) = (hoje, 0);
        if (gastoNoDia + centavos > limiteDiario) revert LimiteDiarioExcedido(limiteDiario > gastoNoDia ? limiteDiario - gastoNoDia : 0);
        gastoNoDia += uint128(centavos);
        id = fundo.pedirResgate(cotas);
    }

    function reduzirLimite(uint256 centavos, uint256 prazo, WebAuthn.WebAuthnAuth calldata a) external {
        if (centavos >= limiteDiario) revert LimiteDiarioExcedido(limiteDiario);
        _autorizar(fraseLimite(centavos), prazo, a);
        limiteDiario = centavos;
    }

    function cancelarRecuperacao(uint256 prazo, WebAuthn.WebAuthnAuth calldata a) external {
        _autorizar(fraseCancelar(), prazo, a);
        delete recuperacao;
        emit RecuperacaoCancelada();
    }

    function _autorizar(string memory frase, uint256 prazo, WebAuthn.WebAuthnAuth calldata a) private {
        if (block.timestamp > prazo) revert AutorizacaoVencida();
        if (!WebAuthn.verify(abi.encodePacked(desafio(frase, prazo)), a, bytes32(x), bytes32(y), true)) revert AutorizacaoInvalida();
        emit Autorizado(nonce++, frase);
    }

    // ---------- perdi o celular ----------

    function fraseGuardiao(bytes32 credencial, uint256 x_, uint256 y_) public view returns (string memory) {
        return string.concat(
            "Confirmo que conheco a pessoa dona desta conta e autorizo o novo celular dela.\nConta: ", Strings.toHexString(address(this)),
            "\nCelular novo: ", uint256(keccak256(abi.encode(credencial, x_, y_))).toHexString(32), "\nPedido: ", nonce.toString(), "\nRede: ", block.chainid.toString()
        );
    }

    /// Duas de três pessoas de confiança aprovam o mesmo celular novo. Depois há uma espera em que o dono pode cancelar.
    function aprovarRecuperacao(uint8 i, bytes32 credencial, uint256 x_, uint256 y_, bytes calldata assinatura) external {
        bytes32 h = MessageHashUtils.toEthSignedMessageHash(bytes(fraseGuardiao(credencial, x_, y_)));
        if (i > 2 || ECDSA.recover(h, assinatura) != guardioes[i]) revert GuardiaoInvalido();
        if (IFabrica(fabrica).contaDe(credencial) != address(0)) revert RecuperacaoIndisponivel(); // celular já usado em outra conta
        Recuperacao storage r = recuperacao;
        if (r.x != x_ || r.y != y_ || r.credencial != credencial) {
            if (r.liberaEm != 0) revert RecuperacaoIndisponivel(); // já aprovada: só o dono cancela
            delete recuperacao;
            (r.x, r.y, r.credencial) = (x_, y_, credencial);
        }
        uint8 marca = uint8(1 << i);
        if (r.aprovacoes & marca != 0) revert GuardiaoInvalido();
        r.aprovacoes |= marca;
        r.votos++;
        if (r.votos == GUARDIOES_NECESSARIOS) r.liberaEm = uint64(block.timestamp) + esperaRecuperacao;
        emit RecuperacaoAprovada(guardioes[i], r.votos, r.liberaEm);
    }

    function concluirRecuperacao() external {
        Recuperacao memory r = recuperacao;
        if (r.liberaEm == 0 || block.timestamp < r.liberaEm) revert RecuperacaoIndisponivel();
        (x, y) = (r.x, r.y);
        nonce++; // invalida qualquer autorização do celular antigo
        delete recuperacao;
        IFabrica(fabrica).trocarCredencial(r.credencial);
        emit AcessoRecuperado(r.credencial);
    }
}

interface IFabrica {
    function contaDe(bytes32 credencial) external view returns (address);
    function trocarCredencial(bytes32 nova) external;
}
