// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// FICTÍCIO. Representa, na rede de teste, os reais simulados que estão na conta de custódia. Não tem valor.
contract RealDeTeste is ERC20 {
    address public immutable fundo;

    error SomenteFundo();

    modifier soFundo() {
        if (msg.sender != fundo) revert SomenteFundo();
        _;
    }

    constructor(address fundo_) ERC20("Real de Teste (FICTICIO)", "BRLT") {
        fundo = fundo_;
    }

    function decimals() public pure override returns (uint8) {
        return 2;
    }

    function registrarEntrada(uint256 centavos) external soFundo {
        _mint(fundo, centavos);
    }

    function registrarSaida(uint256 centavos) external soFundo {
        _burn(fundo, centavos);
    }
}
