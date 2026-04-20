// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IToken} from "../interfaces/IToken.sol";
import {IIdentityRegistry} from "../interfaces/IIdentityRegistry.sol";
import {ICompliance} from "../interfaces/ICompliance.sol";

/// @title Token — ERC3643 T-REX Security Token
/// @notice ERC20 extended with:
///   - Identity verification on every transfer (isVerified via IdentityRegistry).
///   - Compliance gating (canTransfer / transferred hooks via ICompliance).
///   - Agent-managed minting, burning, and forced transfers.
///   - Partial and full address freezing.
contract Token is ERC20, Ownable, IToken {
    IIdentityRegistry private _identityRegistry;
    ICompliance private _compliance;

    event IdentityRegistryUpdated(address indexed newRegistry);

    mapping(address => bool) private _frozen;
    mapping(address => uint256) private _frozenTokens;
    mapping(address => bool) private _agents;

    modifier onlyAgent() {
        require(_agents[msg.sender] || msg.sender == owner(), "Token: not agent");
        _;
    }

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(
        address _owner,
        string memory _name,
        string memory _symbol,
        address identityRegistry_,
        address compliance_
    ) ERC20(_name, _symbol) Ownable(_owner) {
        _identityRegistry = IIdentityRegistry(identityRegistry_);
        _compliance = ICompliance(compliance_);
    }

    // -------------------------------------------------------------------------
    // Agent management
    // -------------------------------------------------------------------------

    function addAgent(address _agent) external onlyOwner {
        _agents[_agent] = true;
        emit AgentAdded(_agent);
    }

    function removeAgent(address _agent) external onlyOwner {
        _agents[_agent] = false;
        emit AgentRemoved(_agent);
    }

    // -------------------------------------------------------------------------
    // Minting & burning (agent-only)
    // -------------------------------------------------------------------------

    function mint(address _to, uint256 _amount) external override onlyAgent {
        require(_identityRegistry.isVerified(_to), "Token: recipient not verified");
        require(_compliance.canTransfer(address(0), _to, _amount), "Token: compliance rejected mint");
        _mint(_to, _amount);
        _compliance.created(_to, _amount);
    }

    function burn(address _from, uint256 _amount) external override onlyAgent {
        require(balanceOf(_from) - _frozenTokens[_from] >= _amount, "Token: insufficient unfrozen balance");
        _burn(_from, _amount);
        _compliance.destroyed(_from, _amount);
    }

    // -------------------------------------------------------------------------
    // Forced transfer (agent-only, bypasses freeze but not identity)
    // -------------------------------------------------------------------------

    function forcedTransfer(address _from, address _to, uint256 _amount)
        external
        override
        onlyAgent
        returns (bool)
    {
        require(_identityRegistry.isVerified(_to), "Token: recipient not verified");
        require(balanceOf(_from) >= _amount, "Token: insufficient balance");
        _transfer(_from, _to, _amount);
        _compliance.transferred(_from, _to, _amount);
        return true;
    }

    // -------------------------------------------------------------------------
    // Freezing (agent-only)
    // -------------------------------------------------------------------------

    function setAddressFrozen(address _addr, bool _freeze) external override onlyAgent {
        _frozen[_addr] = _freeze;
        emit AddressFrozen(_addr, _freeze, msg.sender);
    }

    function freezePartialTokens(address _addr, uint256 _amount) external override onlyAgent {
        require(balanceOf(_addr) - _frozenTokens[_addr] >= _amount, "Token: insufficient unfrozen balance");
        _frozenTokens[_addr] += _amount;
        emit TokenFrozen(_addr, true);
    }

    function unfreezePartialTokens(address _addr, uint256 _amount) external override onlyAgent {
        require(_frozenTokens[_addr] >= _amount, "Token: insufficient frozen tokens");
        _frozenTokens[_addr] -= _amount;
        emit TokenFrozen(_addr, false);
    }

    // -------------------------------------------------------------------------
    // ERC20 transfer hooks — identity + compliance checks
    // -------------------------------------------------------------------------

    function transfer(address _to, uint256 _amount) public override(ERC20) returns (bool) {
        _requireTransferAllowed(msg.sender, _to, _amount);
        super.transfer(_to, _amount);
        _compliance.transferred(msg.sender, _to, _amount);
        return true;
    }

    function transferFrom(address _from, address _to, uint256 _amount)
        public
        override(ERC20)
        returns (bool)
    {
        _requireTransferAllowed(_from, _to, _amount);
        super.transferFrom(_from, _to, _amount);
        _compliance.transferred(_from, _to, _amount);
        return true;
    }

    // -------------------------------------------------------------------------
    // Queries
    // -------------------------------------------------------------------------

    function setIdentityRegistry(address newRegistry) external onlyOwner {
        require(newRegistry != address(0), "Token: zero registry");
        _identityRegistry = IIdentityRegistry(newRegistry);
        emit IdentityRegistryUpdated(newRegistry);
    }

    function identityRegistry() external view override returns (IIdentityRegistry) {
        return _identityRegistry;
    }

    function compliance() external view override returns (ICompliance) {
        return _compliance;
    }

    function isFrozen(address _addr) external view override returns (bool) {
        return _frozen[_addr];
    }

    function getFrozenTokens(address _addr) external view override returns (uint256) {
        return _frozenTokens[_addr];
    }

    // -------------------------------------------------------------------------
    // Internal
    // -------------------------------------------------------------------------

    function _requireTransferAllowed(address _from, address _to, uint256 _amount) internal view {
        require(!_frozen[_from], "Token: sender address frozen");
        require(!_frozen[_to], "Token: recipient address frozen");
        require(
            balanceOf(_from) - _frozenTokens[_from] >= _amount,
            "Token: insufficient unfrozen balance"
        );
        require(_identityRegistry.isVerified(_to), "Token: recipient not verified");
        require(_compliance.canTransfer(_from, _to, _amount), "Token: compliance rejected");
    }
}
