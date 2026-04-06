// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {ClaimIssuer}            from "../src/identity/ClaimIssuer.sol";
import {ClaimTopicsRegistry}    from "../src/registry/ClaimTopicsRegistry.sol";
import {TrustedIssuersRegistry} from "../src/registry/TrustedIssuersRegistry.sol";
import {IdentityRegistry}       from "../src/registry/IdentityRegistry.sol";
import {BasicCompliance}        from "../src/compliance/BasicCompliance.sol";
import {Token}                  from "../src/token/Token.sol";

contract Deploy is Script {
    uint256 constant KYC_TOPIC = 1;

    function run() external {
        uint256 deployerPk    = vm.envUint("DEPLOYER_PRIVATE_KEY");
        uint256 claimSignerPk = vm.envUint("CLAIM_SIGNER_PRIVATE_KEY");

        address deployer    = vm.addr(deployerPk);
        address claimSigner = vm.addr(claimSignerPk);

        console.log("Deployer:     ", deployer);
        console.log("Claim signer: ", claimSigner);

        vm.startBroadcast(deployerPk);

        // 1. ClaimIssuer — register claim signer key
        ClaimIssuer claimIssuer = new ClaimIssuer(deployer);
        bytes32 claimSignerKey = keccak256(abi.encode(claimSigner));
        claimIssuer.addKey(claimSignerKey, 3 /* CLAIM_SIGNER_KEY */, 1 /* ECDSA */);
        console.log("ClaimIssuer:             ", address(claimIssuer));

        // 2. Claim topics registry
        ClaimTopicsRegistry topicsRegistry = new ClaimTopicsRegistry(deployer);
        topicsRegistry.addClaimTopic(KYC_TOPIC);
        console.log("ClaimTopicsRegistry:     ", address(topicsRegistry));

        // 3. Trusted issuers registry
        TrustedIssuersRegistry trustedRegistry = new TrustedIssuersRegistry(deployer);
        uint256[] memory topics = new uint256[](1);
        topics[0] = KYC_TOPIC;
        trustedRegistry.addTrustedIssuer(claimIssuer, topics);
        console.log("TrustedIssuersRegistry:  ", address(trustedRegistry));

        // 4. Identity registry
        IdentityRegistry identityRegistry = new IdentityRegistry(
            deployer,
            address(topicsRegistry),
            address(trustedRegistry)
        );
        console.log("IdentityRegistry:        ", address(identityRegistry));

        // 5. Compliance
        BasicCompliance compliance = new BasicCompliance(
            deployer,
            100,  // max investors
            0     // max tokens per investor (0 = unlimited)
        );
        console.log("BasicCompliance:         ", address(compliance));

        // 6. Token
        Token token = new Token(
            deployer,
            "WindTunnel Security Token",
            "WST",
            address(identityRegistry),
            address(compliance)
        );
        compliance.bindToken(address(token));
        console.log("Token (WST):             ", address(token));

        vm.stopBroadcast();

        // Print env var block for copy-paste into .env
        console.log("\n--- Add to .env ---");
        console.log("CLAIM_ISSUER_ADDRESS=",             address(claimIssuer));
        console.log("CLAIM_TOPICS_REGISTRY_ADDRESS=",    address(topicsRegistry));
        console.log("TRUSTED_ISSUERS_REGISTRY_ADDRESS=", address(trustedRegistry));
        console.log("IDENTITY_REGISTRY_ADDRESS=",        address(identityRegistry));
        console.log("COMPLIANCE_ADDRESS=",               address(compliance));
        console.log("TOKEN_ADDRESS=",                    address(token));
    }
}
