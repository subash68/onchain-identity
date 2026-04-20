// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {Token} from "../src/token/Token.sol";

/// @notice Points the existing Token at the newly-deployed IdentityRegistry.
contract WireRegistry is Script {
    function run() external {
        uint256 deployerPk   = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address tokenAddr    = vm.envAddress("TOKEN_ADDRESS");
        address newRegistry  = vm.envAddress("IDENTITY_REGISTRY_ADDRESS");

        vm.startBroadcast(deployerPk);
        Token(tokenAddr).setIdentityRegistry(newRegistry);
        vm.stopBroadcast();

        console.log("Token", tokenAddr, "now points to registry", newRegistry);
    }
}
