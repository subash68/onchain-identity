// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {ITrustedIssuersRegistry} from "../interfaces/ITrustedIssuersRegistry.sol";
import {IClaimIssuer} from "../interfaces/IClaimIssuer.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title TrustedIssuersRegistry
/// @notice Maintains approved claim issuers and the claim topics they are trusted to attest.
contract TrustedIssuersRegistry is ITrustedIssuersRegistry, Ownable {
    IClaimIssuer[] private _trustedIssuers;
    mapping(address => uint256[]) private _issuerClaimTopics;
    mapping(address => bool) private _isTrusted;

    constructor(address _owner) Ownable(_owner) {}

    // -------------------------------------------------------------------------
    // Mutations
    // -------------------------------------------------------------------------

    function addTrustedIssuer(IClaimIssuer _trustedIssuer, uint256[] calldata _claimTopics)
        external
        override
        onlyOwner
    {
        require(!_isTrusted[address(_trustedIssuer)], "TrustedIssuersRegistry: issuer already trusted");
        require(_claimTopics.length > 0, "TrustedIssuersRegistry: no topics provided");

        _trustedIssuers.push(_trustedIssuer);
        _issuerClaimTopics[address(_trustedIssuer)] = _claimTopics;
        _isTrusted[address(_trustedIssuer)] = true;

        emit TrustedIssuerAdded(_trustedIssuer, _claimTopics);
    }

    function removeTrustedIssuer(IClaimIssuer _trustedIssuer) external override onlyOwner {
        require(_isTrusted[address(_trustedIssuer)], "TrustedIssuersRegistry: issuer not trusted");

        _isTrusted[address(_trustedIssuer)] = false;
        delete _issuerClaimTopics[address(_trustedIssuer)];

        for (uint256 i = 0; i < _trustedIssuers.length; i++) {
            if (_trustedIssuers[i] == _trustedIssuer) {
                _trustedIssuers[i] = _trustedIssuers[_trustedIssuers.length - 1];
                _trustedIssuers.pop();
                break;
            }
        }

        emit TrustedIssuerRemoved(_trustedIssuer);
    }

    function updateIssuerClaimTopics(IClaimIssuer _trustedIssuer, uint256[] calldata _claimTopics)
        external
        override
        onlyOwner
    {
        require(_isTrusted[address(_trustedIssuer)], "TrustedIssuersRegistry: issuer not trusted");
        require(_claimTopics.length > 0, "TrustedIssuersRegistry: no topics provided");

        _issuerClaimTopics[address(_trustedIssuer)] = _claimTopics;
        emit ClaimTopicsUpdated(_trustedIssuer, _claimTopics);
    }

    // -------------------------------------------------------------------------
    // Queries
    // -------------------------------------------------------------------------

    function isTrustedIssuer(address _issuer) external view override returns (bool) {
        return _isTrusted[_issuer];
    }

    function getTrustedIssuers() external view override returns (IClaimIssuer[] memory) {
        return _trustedIssuers;
    }

    function getTrustedIssuerClaimTopics(IClaimIssuer _trustedIssuer)
        external
        view
        override
        returns (uint256[] memory)
    {
        require(_isTrusted[address(_trustedIssuer)], "TrustedIssuersRegistry: issuer not trusted");
        return _issuerClaimTopics[address(_trustedIssuer)];
    }

    function hasClaimTopic(address _issuer, uint256 _topic) external view override returns (bool) {
        uint256[] storage topics = _issuerClaimTopics[_issuer];
        for (uint256 i = 0; i < topics.length; i++) {
            if (topics[i] == _topic) return true;
        }
        return false;
    }
}
