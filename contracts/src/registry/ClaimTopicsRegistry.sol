// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {IClaimTopicsRegistry} from "../interfaces/IClaimTopicsRegistry.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title ClaimTopicsRegistry
/// @notice Stores the list of claim topics that investors must hold to be verified.
contract ClaimTopicsRegistry is IClaimTopicsRegistry, Ownable {
    uint256[] private _claimTopics;
    mapping(uint256 => bool) private _topicExists;

    constructor(address _owner) Ownable(_owner) {}

    function addClaimTopic(uint256 _claimTopic) external override onlyOwner {
        require(!_topicExists[_claimTopic], "ClaimTopicsRegistry: topic already exists");
        _claimTopics.push(_claimTopic);
        _topicExists[_claimTopic] = true;
        emit ClaimTopicAdded(_claimTopic);
    }

    function removeClaimTopic(uint256 _claimTopic) external override onlyOwner {
        require(_topicExists[_claimTopic], "ClaimTopicsRegistry: topic not found");
        _topicExists[_claimTopic] = false;
        for (uint256 i = 0; i < _claimTopics.length; i++) {
            if (_claimTopics[i] == _claimTopic) {
                _claimTopics[i] = _claimTopics[_claimTopics.length - 1];
                _claimTopics.pop();
                break;
            }
        }
        emit ClaimTopicRemoved(_claimTopic);
    }

    function getClaimTopics() external view override returns (uint256[] memory) {
        return _claimTopics;
    }
}
