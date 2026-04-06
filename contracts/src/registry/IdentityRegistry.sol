// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {IIdentityRegistry} from "../interfaces/IIdentityRegistry.sol";
import {IIdentity} from "../interfaces/IIdentity.sol";
import {IClaimIssuer} from "../interfaces/IClaimIssuer.sol";
import {IClaimTopicsRegistry} from "../interfaces/IClaimTopicsRegistry.sol";
import {ITrustedIssuersRegistry} from "../interfaces/ITrustedIssuersRegistry.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title IdentityRegistry
/// @notice Maps wallet addresses to ONCHAINID contracts and verifies investor eligibility
///         by checking required claim topics against trusted issuers.
contract IdentityRegistry is IIdentityRegistry, Ownable {
    IClaimTopicsRegistry private _claimTopicsRegistry;
    ITrustedIssuersRegistry private _trustedIssuersRegistry;

    mapping(address => IIdentity) private _identities;
    mapping(address => uint16) private _investorCountry;

    // Agents (e.g. the token contract) can register/delete identities.
    mapping(address => bool) private _agents;

    modifier onlyAgent() {
        require(_agents[msg.sender] || msg.sender == owner(), "IdentityRegistry: not agent");
        _;
    }

    constructor(
        address _owner,
        address claimTopicsRegistry_,
        address trustedIssuersRegistry_
    ) Ownable(_owner) {
        _claimTopicsRegistry = IClaimTopicsRegistry(claimTopicsRegistry_);
        _trustedIssuersRegistry = ITrustedIssuersRegistry(trustedIssuersRegistry_);
    }

    // -------------------------------------------------------------------------
    // Agent management
    // -------------------------------------------------------------------------

    function addAgent(address _agent) external onlyOwner {
        _agents[_agent] = true;
    }

    function removeAgent(address _agent) external onlyOwner {
        _agents[_agent] = false;
    }

    // -------------------------------------------------------------------------
    // Identity mutations
    // -------------------------------------------------------------------------

    function registerIdentity(address _userAddress, IIdentity _identity, uint16 _country)
        external
        override
        onlyAgent
    {
        require(address(_identities[_userAddress]) == address(0), "IdentityRegistry: already registered");
        require(address(_identity) != address(0), "IdentityRegistry: zero identity");
        _identities[_userAddress] = _identity;
        _investorCountry[_userAddress] = _country;
        emit IdentityRegistered(_userAddress, _identity);
        emit CountryUpdated(_userAddress, _country);
    }

    function deleteIdentity(address _userAddress) external override onlyAgent {
        require(address(_identities[_userAddress]) != address(0), "IdentityRegistry: not registered");
        IIdentity old = _identities[_userAddress];
        delete _identities[_userAddress];
        delete _investorCountry[_userAddress];
        emit IdentityRemoved(_userAddress, old);
    }

    function updateIdentity(address _userAddress, IIdentity _identity) external override onlyAgent {
        require(address(_identities[_userAddress]) != address(0), "IdentityRegistry: not registered");
        IIdentity old = _identities[_userAddress];
        _identities[_userAddress] = _identity;
        emit IdentityUpdated(old, _identity);
    }

    function updateCountry(address _userAddress, uint16 _country) external override onlyAgent {
        require(address(_identities[_userAddress]) != address(0), "IdentityRegistry: not registered");
        _investorCountry[_userAddress] = _country;
        emit CountryUpdated(_userAddress, _country);
    }

    // -------------------------------------------------------------------------
    // Queries
    // -------------------------------------------------------------------------

    function identity(address _userAddress) external view override returns (IIdentity) {
        return _identities[_userAddress];
    }

    function investorCountry(address _userAddress) external view override returns (uint16) {
        return _investorCountry[_userAddress];
    }

    function claimTopicsRegistry() external view override returns (IClaimTopicsRegistry) {
        return _claimTopicsRegistry;
    }

    function trustedIssuersRegistry() external view override returns (ITrustedIssuersRegistry) {
        return _trustedIssuersRegistry;
    }

    // -------------------------------------------------------------------------
    // isVerified: the core eligibility check
    // -------------------------------------------------------------------------

    /// @notice Returns true iff the investor has, for every required topic, at least one
    ///         valid claim from an issuer that is trusted for that topic.
    function isVerified(address _userAddress) external view override returns (bool) {
        IIdentity userIdentity = _identities[_userAddress];
        if (address(userIdentity) == address(0)) return false;

        uint256[] memory requiredTopics = _claimTopicsRegistry.getClaimTopics();

        for (uint256 t = 0; t < requiredTopics.length; t++) {
            uint256 topic = requiredTopics[t];
            bytes32[] memory claimIds = userIdentity.getClaimIdsByTopic(topic);

            bool topicSatisfied = false;
            for (uint256 c = 0; c < claimIds.length; c++) {
                (, , address issuerAddr, bytes memory sig, bytes memory data,) =
                    userIdentity.getClaim(claimIds[c]);

                // Issuer must be trusted and must be authorised for this topic.
                if (!_trustedIssuersRegistry.isTrustedIssuer(issuerAddr)) continue;
                if (!_trustedIssuersRegistry.hasClaimTopic(issuerAddr, topic)) continue;

                // Signature must be valid (and not revoked for ClaimIssuers).
                IClaimIssuer issuer = IClaimIssuer(issuerAddr);
                try issuer.isClaimValid(userIdentity, topic, sig, data) returns (bool valid) {
                    if (valid) {
                        topicSatisfied = true;
                        break;
                    }
                } catch {
                    continue;
                }

                // If the issuer supports revocation, check it.
                bytes32 claimId = keccak256(abi.encode(issuerAddr, topic));
                try issuer.isClaimRevoked(claimId) returns (bool revoked) {
                    if (!revoked) {
                        topicSatisfied = true;
                        break;
                    }
                } catch {
                    // Not a ClaimIssuer with revocation — treat as valid.
                    topicSatisfied = true;
                    break;
                }
            }

            if (!topicSatisfied) return false;
        }

        return true;
    }
}
