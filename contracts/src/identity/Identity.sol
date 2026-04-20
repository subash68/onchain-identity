// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {IIdentity} from "../interfaces/IIdentity.sol";
import {IERC734} from "../interfaces/IERC734.sol";
import {IERC735} from "../interfaces/IERC735.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title Identity
/// @notice ONCHAINID implementation: ERC734 key management + ERC735 claim holding.
///
///  - One Identity contract is deployed per participant.
///  - The deployer's address keccak256 is stored as the initial MANAGEMENT key.
///  - Claim signatures are: keccak256(abi.encode(identityAddress, topic, data)), ETH-prefixed and signed
///    by a key that holds CLAIM_SIGNER_KEY purpose on the issuer's Identity.
contract Identity is IIdentity, Ownable {
    // ERC-734 key purpose constants
    uint256 internal constant MANAGEMENT_KEY   = 1;
    uint256 internal constant EXECUTION_KEY    = 2;
    uint256 internal constant CLAIM_SIGNER_KEY = 3;
    uint256 internal constant ECDSA            = 1;

    // -------------------------------------------------------------------------
    // ERC-734: Key management
    // -------------------------------------------------------------------------

    mapping(bytes32 => Key) private _keys;
    mapping(uint256 => bytes32[]) private _keysByPurpose;

    uint256 private _executionNonce;
    mapping(uint256 => bool) private _approvals;

    // -------------------------------------------------------------------------
    // ERC-735: Claims
    // -------------------------------------------------------------------------

    mapping(bytes32 => Claim) private _claims;
    mapping(uint256 => bytes32[]) private _claimsByTopic;

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(address _owner) Ownable(_owner) {
        bytes32 ownerKey = keccak256(abi.encode(_owner));
        _addKey(ownerKey, MANAGEMENT_KEY, ECDSA);
        _addKey(ownerKey, CLAIM_SIGNER_KEY, ECDSA);
    }

    // -------------------------------------------------------------------------
    // ERC-734: Key queries
    // -------------------------------------------------------------------------

    function getKey(bytes32 _key)
        external
        view
        returns (uint256[] memory purposes, uint256 keyType, bytes32 key)
    {
        Key storage k = _keys[_key];
        return (k.purposes, k.keyType, k.key);
    }

    function getKeyPurposes(bytes32 _key) external view returns (uint256[] memory) {
        return _keys[_key].purposes;
    }

    function getKeysByPurpose(uint256 _purpose) external view returns (bytes32[] memory) {
        return _keysByPurpose[_purpose];
    }

    function keyHasPurpose(bytes32 _key, uint256 _purpose) public view returns (bool) {
        uint256[] memory purposes = _keys[_key].purposes;
        for (uint256 i = 0; i < purposes.length; i++) {
            if (purposes[i] == _purpose) return true;
        }
        return false;
    }

    // -------------------------------------------------------------------------
    // ERC-734: Key mutations
    // -------------------------------------------------------------------------

    function addKey(bytes32 _key, uint256 _purpose, uint256 _keyType) external returns (bool) {
        _requireManagementKey();
        _addKey(_key, _purpose, _keyType);
        return true;
    }

    function removeKey(bytes32 _key, uint256 _purpose) external returns (bool) {
        _requireManagementKey();

        Key storage k = _keys[_key];
        uint256[] storage purposes = k.purposes;
        bool found = false;
        for (uint256 i = 0; i < purposes.length; i++) {
            if (purposes[i] == _purpose) {
                purposes[i] = purposes[purposes.length - 1];
                purposes.pop();
                found = true;
                break;
            }
        }
        require(found, "Identity: key purpose not found");

        // Remove from the purpose index.
        bytes32[] storage byPurpose = _keysByPurpose[_purpose];
        for (uint256 i = 0; i < byPurpose.length; i++) {
            if (byPurpose[i] == _key) {
                byPurpose[i] = byPurpose[byPurpose.length - 1];
                byPurpose.pop();
                break;
            }
        }

        emit KeyRemoved(_key, _purpose, k.keyType);
        return true;
    }

    // -------------------------------------------------------------------------
    // ERC-734: Execution
    // -------------------------------------------------------------------------

    function execute(address _to, uint256 _value, bytes calldata _data)
        external
        payable
        returns (uint256 executionId)
    {
        _requireExecutionKey();
        executionId = _executionNonce++;
        emit ExecutionRequested(executionId, _to, _value, _data);
        _execute(_to, _value, _data);
        emit Executed(executionId, _to, _value, _data);
    }

    function approve(uint256 _id, bool _approve) external returns (bool) {
        _requireManagementKey();
        _approvals[_id] = _approve;
        emit Approved(_id, _approve);
        return true;
    }

    // -------------------------------------------------------------------------
    // ERC-735: Claim queries
    // -------------------------------------------------------------------------

    function getClaim(bytes32 _claimId)
        external
        view
        returns (
            uint256 topic,
            uint256 scheme,
            address issuer,
            bytes memory signature,
            bytes memory data,
            string memory uri
        )
    {
        Claim storage c = _claims[_claimId];
        return (c.topic, c.scheme, c.issuer, c.signature, c.data, c.uri);
    }

    function getClaimIdsByTopic(uint256 _topic) external view returns (bytes32[] memory) {
        return _claimsByTopic[_topic];
    }

    // -------------------------------------------------------------------------
    // ERC-735: Claim mutations
    // -------------------------------------------------------------------------

    function addClaim(
        uint256 _topic,
        uint256 _scheme,
        address _issuer,
        bytes calldata _signature,
        bytes calldata _data,
        string calldata _uri
    ) external returns (bytes32 claimId) {
        // Only the claim holder itself or a key with CLAIM_SIGNER_KEY may add claims.
        require(
            msg.sender == address(this) || _hasClaimSignerKey(msg.sender) || msg.sender == owner(),
            "Identity: not authorised to add claim"
        );

        claimId = keccak256(abi.encode(_issuer, _topic));

        if (_claims[claimId].issuer != address(0)) {
            // Update: remove from old topic index, re-add under (possibly new) topic.
            _removeFromTopicIndex(claimId, _claims[claimId].topic);
            _claimsByTopic[_topic].push(claimId);
            emit ClaimChanged(claimId, _topic, _scheme, _issuer, _signature, _data, _uri);
        } else {
            _claimsByTopic[_topic].push(claimId);
            emit ClaimAdded(claimId, _topic, _scheme, _issuer, _signature, _data, _uri);
        }

        _claims[claimId] = Claim({
            topic: _topic,
            scheme: _scheme,
            issuer: _issuer,
            signature: _signature,
            data: _data,
            uri: _uri
        });
    }

    function removeClaim(bytes32 _claimId) external returns (bool) {
        _requireManagementKey();
        Claim storage c = _claims[_claimId];
        require(c.issuer != address(0), "Identity: claim not found");

        _removeFromTopicIndex(_claimId, c.topic);
        emit ClaimRemoved(_claimId, c.topic, c.scheme, c.issuer, c.signature, c.data, c.uri);
        delete _claims[_claimId];
        return true;
    }

    // -------------------------------------------------------------------------
    // IIdentity: Claim validation
    // -------------------------------------------------------------------------

    /// @notice Verifies that `_sig` is a valid ECDSA signature from a CLAIM_SIGNER_KEY
    ///         held on `_identity` over `keccak256(encode(address(this), _topic, _data))`.
    function isClaimValid(
        IIdentity _identity,
        uint256 _topic,
        bytes calldata _sig,
        bytes calldata _data
    ) external view virtual returns (bool) {
        // Digest: the identity that holds the claim, not the issuer.
        bytes32 dataHash = keccak256(abi.encode(address(_identity), _topic, _data));
        bytes32 prefixedHash = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", dataHash));

        address recovered = _recoverSigner(prefixedHash, _sig);
        if (recovered == address(0)) return false;

        // Key must belong to THIS issuer identity, not the user's identity.
        bytes32 recoveredKey = keccak256(abi.encode(recovered));
        return keyHasPurpose(recoveredKey, CLAIM_SIGNER_KEY);
    }

    // -------------------------------------------------------------------------
    // Internal helpers
    // -------------------------------------------------------------------------

    function _addKey(bytes32 _key, uint256 _purpose, uint256 _keyType) internal {
        // Avoid duplicating a purpose for the same key.
        uint256[] storage existing = _keys[_key].purposes;
        for (uint256 i = 0; i < existing.length; i++) {
            if (existing[i] == _purpose) return;
        }

        if (_keys[_key].key == bytes32(0)) {
            _keys[_key].key = _key;
            _keys[_key].keyType = _keyType;
        }
        _keys[_key].purposes.push(_purpose);
        _keysByPurpose[_purpose].push(_key);
        emit KeyAdded(_key, _purpose, _keyType);
    }

    function _requireManagementKey() internal view {
        bytes32 senderKey = keccak256(abi.encode(msg.sender));
        require(keyHasPurpose(senderKey, MANAGEMENT_KEY) || msg.sender == owner(), "Identity: not a management key");
    }

    function _requireExecutionKey() internal view {
        bytes32 senderKey = keccak256(abi.encode(msg.sender));
        require(
            keyHasPurpose(senderKey, EXECUTION_KEY) || keyHasPurpose(senderKey, MANAGEMENT_KEY)
                || msg.sender == owner(),
            "Identity: not an execution key"
        );
    }

    function _hasClaimSignerKey(address _addr) internal view returns (bool) {
        bytes32 key = keccak256(abi.encode(_addr));
        return keyHasPurpose(key, CLAIM_SIGNER_KEY);
    }

    function _removeFromTopicIndex(bytes32 _claimId, uint256 _topic) internal {
        bytes32[] storage ids = _claimsByTopic[_topic];
        for (uint256 i = 0; i < ids.length; i++) {
            if (ids[i] == _claimId) {
                ids[i] = ids[ids.length - 1];
                ids.pop();
                break;
            }
        }
    }

    function _execute(address _to, uint256 _value, bytes memory _data) internal {
        (bool success,) = _to.call{value: _value}(_data);
        require(success, "Identity: execution failed");
    }

    function _recoverSigner(bytes32 _hash, bytes memory _sig) internal pure returns (address) {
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
