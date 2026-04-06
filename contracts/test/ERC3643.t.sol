// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";

import {Identity} from "../src/identity/Identity.sol";
import {ClaimIssuer} from "../src/identity/ClaimIssuer.sol";
import {ClaimTopicsRegistry} from "../src/registry/ClaimTopicsRegistry.sol";
import {TrustedIssuersRegistry} from "../src/registry/TrustedIssuersRegistry.sol";
import {IdentityRegistry} from "../src/registry/IdentityRegistry.sol";
import {BasicCompliance} from "../src/compliance/BasicCompliance.sol";
import {Token} from "../src/token/Token.sol";

import {IIdentity} from "../src/interfaces/IIdentity.sol";
import {IClaimIssuer} from "../src/interfaces/IClaimIssuer.sol";

/// @notice Shared fixture with the full ERC3643 stack deployed.
abstract contract ERC3643Fixture is Test {
    // ERC-734 key purpose constants (mirrors IERC734)
    uint256 constant MANAGEMENT_KEY    = 1;
    uint256 constant EXECUTION_KEY     = 2;
    uint256 constant CLAIM_SIGNER_KEY  = 3;
    uint256 constant ECDSA_SCHEME      = 1;

    // Claim topic constants
    uint256 constant KYC_TOPIC = 1;
    uint256 constant AML_TOPIC = 2;

    // Country codes (ISO-3166)
    uint16 constant COUNTRY_US = 840;
    uint16 constant COUNTRY_GB = 826;

    // Accounts
    address internal deployer = makeAddr("deployer");
    address internal investor1 = makeAddr("investor1");
    address internal investor2 = makeAddr("investor2");

    // Signing keys — we use vm.sign so the private key is the test control.
    uint256 internal issuerSignerPk = 0xB0B;
    address internal issuerSigner = vm.addr(issuerSignerPk);

    // Contracts
    ClaimIssuer internal claimIssuer;
    ClaimTopicsRegistry internal topicsRegistry;
    TrustedIssuersRegistry internal trustedIssuersRegistry;
    IdentityRegistry internal identityRegistry;
    BasicCompliance internal compliance;
    Token internal token;

    Identity internal identity1;
    Identity internal identity2;

    function setUp() public virtual {
        vm.startPrank(deployer);

        // 1. Deploy claim issuer (trusted KYC/AML attester).
        claimIssuer = new ClaimIssuer(deployer);
        // Add the off-chain signer as CLAIM_SIGNER_KEY on the issuer's identity.
        bytes32 signerKey = keccak256(abi.encode(issuerSigner));
        claimIssuer.addKey(signerKey, CLAIM_SIGNER_KEY, ECDSA_SCHEME);

        // 2. Deploy registries.
        topicsRegistry = new ClaimTopicsRegistry(deployer);
        topicsRegistry.addClaimTopic(KYC_TOPIC);

        trustedIssuersRegistry = new TrustedIssuersRegistry(deployer);
        uint256[] memory topics = new uint256[](1);
        topics[0] = KYC_TOPIC;
        trustedIssuersRegistry.addTrustedIssuer(IClaimIssuer(address(claimIssuer)), topics);

        identityRegistry = new IdentityRegistry(
            deployer,
            address(topicsRegistry),
            address(trustedIssuersRegistry)
        );

        // 3. Deploy compliance (max 100 investors, 0 = unlimited per investor).
        compliance = new BasicCompliance(deployer, 100, 0);

        // 4. Deploy the security token.
        token = new Token(
            deployer,
            "WindTunnel Security Token",
            "WST",
            address(identityRegistry),
            address(compliance)
        );

        compliance.bindToken(address(token));

        // 5. Deploy investor identities and register them.
        identity1 = new Identity(investor1);
        identity2 = new Identity(investor2);

        identityRegistry.registerIdentity(investor1, IIdentity(address(identity1)), COUNTRY_US);
        identityRegistry.registerIdentity(investor2, IIdentity(address(identity2)), COUNTRY_GB);

        vm.stopPrank();

        // 6. Issue KYC claims to both investors (signed off-chain by issuerSigner).
        _issueKycClaim(identity1, investor1);
        _issueKycClaim(identity2, investor2);
    }

    // -------------------------------------------------------------------------
    // Helper: build and attach a KYC claim to an identity.
    // -------------------------------------------------------------------------

    function _issueKycClaim(Identity _identity, address _investor) internal {
        bytes memory data = abi.encode(_investor, "KYC_PASSED");

        // Digest as expected by Identity.isClaimValid.
        bytes32 dataHash = keccak256(abi.encode(address(_identity), KYC_TOPIC, data));
        bytes32 prefixedHash =
            keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", dataHash));

        (uint8 v, bytes32 r, bytes32 s) = vm.sign(issuerSignerPk, prefixedHash);
        bytes memory sig = abi.encodePacked(r, s, v);

        // The investor (identity owner) adds the claim to their own identity.
        vm.prank(_investor);
        _identity.addClaim(KYC_TOPIC, ECDSA_SCHEME, address(claimIssuer), sig, data, "ipfs://kyc");
    }
}

// =============================================================================
// Test suites
// =============================================================================

contract IdentityTest is ERC3643Fixture {
    function test_ownerHasManagementKey() public view {
        bytes32 ownerKey = keccak256(abi.encode(investor1));
        assertTrue(identity1.keyHasPurpose(ownerKey, MANAGEMENT_KEY));
    }

    function test_addAndRemoveKey() public {
        address newKey = makeAddr("newKey");
        bytes32 keyHash = keccak256(abi.encode(newKey));

        vm.prank(investor1);
        identity1.addKey(keyHash, EXECUTION_KEY, ECDSA_SCHEME);
        assertTrue(identity1.keyHasPurpose(keyHash, EXECUTION_KEY));

        vm.prank(investor1);
        identity1.removeKey(keyHash, EXECUTION_KEY);
        assertFalse(identity1.keyHasPurpose(keyHash, EXECUTION_KEY));
    }

    function test_addKey_revertIfNotManagement() public {
        bytes32 key = keccak256(abi.encode(makeAddr("rogue")));
        vm.prank(makeAddr("rogue"));
        vm.expectRevert("Identity: not a management key");
        identity1.addKey(key, EXECUTION_KEY, ECDSA_SCHEME);
    }

    function test_claimIsPresent() public view {
        bytes32[] memory ids = identity1.getClaimIdsByTopic(KYC_TOPIC);
        assertEq(ids.length, 1);
    }

    function test_isClaimValid() public view {
        bytes32[] memory ids = identity1.getClaimIdsByTopic(KYC_TOPIC);
        (, , , bytes memory sig, bytes memory data,) = identity1.getClaim(ids[0]);

        bool valid = claimIssuer.isClaimValid(IIdentity(address(identity1)), KYC_TOPIC, sig, data);
        assertTrue(valid);
    }

    function test_isClaimInvalidAfterRevocation() public {
        bytes32[] memory ids = identity1.getClaimIdsByTopic(KYC_TOPIC);
        bytes32 claimId = ids[0];
        (, , , bytes memory sig, bytes memory data,) = identity1.getClaim(claimId);

        vm.prank(deployer);
        claimIssuer.revokeClaim(claimId);

        bool valid = claimIssuer.isClaimValid(IIdentity(address(identity1)), KYC_TOPIC, sig, data);
        assertFalse(valid);
    }
}

contract RegistryTest is ERC3643Fixture {
    function test_investorIsVerified() public view {
        assertTrue(identityRegistry.isVerified(investor1));
        assertTrue(identityRegistry.isVerified(investor2));
    }

    function test_unregisteredAddressNotVerified() public {
        assertFalse(identityRegistry.isVerified(makeAddr("unknown")));
    }

    function test_investorNotVerifiedAfterClaimRevoked() public {
        bytes32[] memory ids = identity1.getClaimIdsByTopic(KYC_TOPIC);
        bytes32 claimId = ids[0];

        vm.prank(deployer);
        claimIssuer.revokeClaim(claimId);

        assertFalse(identityRegistry.isVerified(investor1));
    }

    function test_countryTracked() public view {
        assertEq(identityRegistry.investorCountry(investor1), COUNTRY_US);
        assertEq(identityRegistry.investorCountry(investor2), COUNTRY_GB);
    }

    function test_trustedIssuerRemovedBreaksVerification() public {
        vm.prank(deployer);
        trustedIssuersRegistry.removeTrustedIssuer(IClaimIssuer(address(claimIssuer)));

        assertFalse(identityRegistry.isVerified(investor1));
    }

    function test_addingNewTopicRequirementBreaksVerification() public {
        vm.prank(deployer);
        topicsRegistry.addClaimTopic(AML_TOPIC);

        // investor1 doesn't have an AML claim yet.
        assertFalse(identityRegistry.isVerified(investor1));
    }
}

contract TokenTransferTest is ERC3643Fixture {
    function setUp() public override {
        super.setUp();
        // Mint initial tokens to investor1.
        vm.prank(deployer);
        token.mint(investor1, 1000 ether);
    }

    function test_mintIncreasesBalance() public view {
        assertEq(token.balanceOf(investor1), 1000 ether);
    }

    function test_transferToVerifiedInvestor() public {
        vm.prank(investor1);
        token.transfer(investor2, 100 ether);
        assertEq(token.balanceOf(investor2), 100 ether);
        assertEq(token.balanceOf(investor1), 900 ether);
    }

    function test_transferRevertWhenRecipientNotVerified() public {
        address stranger = makeAddr("stranger");
        vm.prank(investor1);
        vm.expectRevert("Token: recipient not verified");
        token.transfer(stranger, 100 ether);
    }

    function test_transferRevertWhenSenderFrozen() public {
        vm.prank(deployer);
        token.setAddressFrozen(investor1, true);

        vm.prank(investor1);
        vm.expectRevert("Token: sender address frozen");
        token.transfer(investor2, 100 ether);
    }

    function test_forcedTransfer() public {
        vm.prank(deployer);
        token.forcedTransfer(investor1, investor2, 200 ether);
        assertEq(token.balanceOf(investor2), 200 ether);
    }

    function test_burnReducesBalance() public {
        vm.prank(deployer);
        token.burn(investor1, 500 ether);
        assertEq(token.balanceOf(investor1), 500 ether);
    }

    function test_partialFreeze() public {
        vm.prank(deployer);
        token.freezePartialTokens(investor1, 800 ether);

        // Only 200 unfrozen → transfer of 201 should fail.
        vm.prank(investor1);
        vm.expectRevert("Token: insufficient unfrozen balance");
        token.transfer(investor2, 201 ether);

        // Transfer within unfrozen amount succeeds.
        vm.prank(investor1);
        token.transfer(investor2, 200 ether);
        assertEq(token.balanceOf(investor2), 200 ether);
    }

    function test_complianceInvestorCountCap() public {
        // Set cap to 1 (only investor1 allowed, investor2 would be a second).
        vm.prank(deployer);
        compliance.setMaxInvestors(1);

        // investor1 already has tokens → investor count = 1.
        // Transferring to investor2 (new recipient) would push to 2 → fail.
        vm.prank(investor1);
        vm.expectRevert("Token: compliance rejected");
        token.transfer(investor2, 100 ether);
    }

    function test_mintRevertWhenRecipientNotVerified() public {
        vm.prank(deployer);
        vm.expectRevert("Token: recipient not verified");
        token.mint(makeAddr("nobody"), 100 ether);
    }
}
