// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {Conta} from "./Conta.sol";
import {FundoHorizonte} from "./FundoHorizonte.sol";

/// Cria a conta da pessoa em segundo plano. O cadastro é fictício: no cenário, toda conta nova fica habilitada.
contract Fabrica {
    FundoHorizonte public immutable fundo;
    address public immutable operador;
    address public immutable modelo;
    uint256 public immutable limiteInicial;
    uint64 public immutable espera;

    mapping(bytes32 credencial => address) public contaDe;
    mapping(address conta => bool) public criada;

    event ContaCriada(address indexed conta, bytes32 indexed credencial);

    error SemPermissao();
    error CredencialEmUso();

    constructor(FundoHorizonte fundo_, address operador_, uint256 limite_, uint64 espera_) {
        (fundo, operador, limiteInicial, espera) = (fundo_, operador_, limite_, espera_);
        modelo = address(new Conta());
    }

    /// Repetir o pedido com a mesma credencial e a mesma chave devolve a conta que já existe.
    function criar(bytes32 credencial, uint256 x, uint256 y, address[3] calldata guardioes) external returns (address conta) {
        if (msg.sender != operador) revert SemPermissao();
        conta = contaDe[credencial];
        if (conta != address(0)) {
            if (Conta(conta).x() != x || Conta(conta).y() != y) revert CredencialEmUso();
            return conta;
        }
        conta = Clones.cloneDeterministic(modelo, keccak256(abi.encode(credencial, x, y, guardioes)));
        Conta(conta).iniciar(fundo, x, y, guardioes, limiteInicial, espera);
        contaDe[credencial] = conta;
        criada[conta] = true;
        fundo.habilitar(conta);
        emit ContaCriada(conta, credencial);
    }

    function trocarCredencial(bytes32 nova) external {
        if (!criada[msg.sender]) revert SemPermissao();
        if (contaDe[nova] != address(0)) revert CredencialEmUso();
        contaDe[nova] = msg.sender;
    }
}
