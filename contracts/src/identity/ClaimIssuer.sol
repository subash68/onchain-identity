// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {Identity} from "./Identity.sol";
import {IClaimIssuer} from "../interfaces/IClaimIssuer.sol";
import {IIdentity} from "../interfaces/IIdentity.sol";

/// @title ClaimIssuer
/// @notice A trusted entity that signs claims about other identities.
///         Adds revocation on top of the base Identity.
contract ClaimIssuer is Identity, IClaimIssuer {
    mapping(bytes32 => bool) private _revokedClaims;

    constructor(address _owner) Identity(_owner) {}

    // -------------------------------------------------------------------------
    // Revocation
    // -------------------------------------------------------------------------

    function revokeClaim(bytes32 _claimId) external override {
        _requireManagementKeyOrOwner();
        _revokedClaims[_claimId] = true;
        emit ClaimRevoked(_claimId);
    }

    function isClaimRevoked(bytes32 _claimId) external view override returns (bool) {
        return _revokedClaims[_claimId];
    }

    // -------------------------------------------------------------------------
    // Override isClaimValid to honour revocations
    // -------------------------------------------------------------------------

    function isClaimValid(
        IIdentity _identity,
        uint256 _topic,
        bytes calldata _sig,
        bytes calldata _data
    ) external view override(Identity, IIdentity) returns (bool) {
        bytes32 dataHash = keccak256(abi.encode(address(_identity), _topic, _data));
        bytes32 prefixedHash = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", dataHash));

        address recovered = _recoverSignerPublic(prefixedHash, _sig);
        if (recovered == address(0)) return false;

        // Key must belong to THIS issuer, not the user identity.
        bytes32 recoveredKey = keccak256(abi.encode(recovered));
        if (!keyHasPurpose(recoveredKey, CLAIM_SIGNER_KEY)) return false;

        // Claim id is keccak256(issuer, topic) — check revocation.
        bytes32 claimId = keccak256(abi.encode(address(this), _topic));
        return !_revokedClaims[claimId];
    }

    // -------------------------------------------------------------------------
    // Helpers (public so the override above can call it without visibility issues)
    // -------------------------------------------------------------------------

    function _requireManagementKeyOrOwner() internal view {
        bytes32 senderKey = keccak256(abi.encode(msg.sender));
        require(
            keyHasPurpose(senderKey, MANAGEMENT_KEY) || msg.sender == owner(),
            "ClaimIssuer: not management key"
        );
    }

    function _recoverSignerPublic(bytes32 _hash, bytes memory _sig) internal pure returns (address) {
        if (_sig.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := mload(add(_sig, 32))
            s := mload(add(_sig, 64))
            v := byte(0, mload(add(_sig, 96)))
        }
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        return ecrecover(_hash, v, r, s);
    }
}
