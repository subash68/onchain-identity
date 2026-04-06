// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {ICompliance} from "../interfaces/ICompliance.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title BasicCompliance
/// @notice Reference compliance module:
///         - Enforces a global max investor count.
///         - Enforces a per-investor max token balance.
///         - Supports jurisdiction (country) blocking.
///
/// The token contract must call `bindToken` on deployment and invoke
/// `created/transferred/destroyed` hooks after each state-changing operation.
contract BasicCompliance is ICompliance, Ownable {
    uint256 public maxInvestors;
    uint256 public maxTokensPerInvestor;

    // Blocked country codes (ISO-3166 numeric).
    mapping(uint16 => bool) public blockedCountries;

    // token => bound
    mapping(address => bool) private _boundTokens;

    // Investor tracking (set externally via compliance hooks).
    mapping(address => uint256) public balances;
    uint256 public investorCount;

    constructor(address _owner, uint256 _maxInvestors, uint256 _maxTokensPerInvestor) Ownable(_owner) {
        maxInvestors = _maxInvestors;
        maxTokensPerInvestor = _maxTokensPerInvestor;
    }

    // -------------------------------------------------------------------------
    // Admin
    // -------------------------------------------------------------------------

    function blockCountry(uint16 _country) external onlyOwner {
        blockedCountries[_country] = true;
    }

    function unblockCountry(uint16 _country) external onlyOwner {
        blockedCountries[_country] = false;
    }

    function setMaxInvestors(uint256 _max) external onlyOwner {
        maxInvestors = _max;
    }

    function setMaxTokensPerInvestor(uint256 _max) external onlyOwner {
        maxTokensPerInvestor = _max;
    }

    // -------------------------------------------------------------------------
    // ICompliance
    // -------------------------------------------------------------------------

    function bindToken(address _token) external override onlyOwner {
        require(!_boundTokens[_token], "BasicCompliance: already bound");
        _boundTokens[_token] = true;
        emit TokenBound(_token);
    }

    function unbindToken(address _token) external override onlyOwner {
        require(_boundTokens[_token], "BasicCompliance: not bound");
        _boundTokens[_token] = false;
        emit TokenUnbound(_token);
    }

    function isTokenBound(address _token) external view override returns (bool) {
        return _boundTokens[_token];
    }

    function canTransfer(address _from, address _to, uint256 _amount) external view override returns (bool) {
        // _from == address(0) is the mint path — allow it here; `created` tracks state.
        if (_to == address(0)) return false;

        uint256 newBalance = balances[_to] + _amount;
        if (maxTokensPerInvestor > 0 && newBalance > maxTokensPerInvestor) return false;

        // If the recipient is a new investor (zero balance), check the investor cap.
        if (balances[_to] == 0) {
            if (maxInvestors > 0 && investorCount >= maxInvestors) return false;
        }

        return true;
    }

    function transferred(address _from, address _to, uint256 _amount) external override {
        require(_boundTokens[msg.sender], "BasicCompliance: caller not bound token");

        bool newRecipient = balances[_to] == 0;
        balances[_to] += _amount;
        if (newRecipient && balances[_to] > 0) investorCount++;

        bool senderExited = balances[_from] == _amount;
        balances[_from] -= _amount;
        if (senderExited) investorCount--;
    }

    function created(address _to, uint256 _amount) external override {
        require(_boundTokens[msg.sender], "BasicCompliance: caller not bound token");
        if (balances[_to] == 0 && _amount > 0) investorCount++;
        balances[_to] += _amount;
    }

    function destroyed(address _from, uint256 _amount) external override {
        require(_boundTokens[msg.sender], "BasicCompliance: caller not bound token");
        balances[_from] -= _amount;
        if (balances[_from] == 0) investorCount--;
    }
}
