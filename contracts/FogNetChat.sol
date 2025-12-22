// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title FogNet group chat with shared encrypted group keys
/// @notice Groups have a random 9-digit encrypted key that members can decrypt
contract FogNetChat is ZamaEthereumConfig {
    struct Group {
        string name;
        address creator;
        uint256 createdAt;
        uint256 memberCount;
        uint256 messageCount;
        bool exists;
    }

    struct Message {
        address sender;
        uint256 timestamp;
        string ciphertext;
    }

    uint256 public groupCount;

    mapping(uint256 => Group) private groups;
    mapping(uint256 => euint32) private groupKeys;
    mapping(uint256 => mapping(address => bool)) private groupMembers;
    mapping(uint256 => Message[]) private groupMessages;

    event GroupCreated(uint256 indexed groupId, address indexed creator, string name);
    event GroupJoined(uint256 indexed groupId, address indexed member);
    event MessageSent(uint256 indexed groupId, uint256 indexed messageIndex, address indexed sender);

    error GroupNotFound(uint256 groupId);
    error AlreadyMember(address account);
    error NotMember(address account);
    error EmptyName();
    error EmptyMessage();
    error MessageNotFound(uint256 groupId, uint256 messageIndex);

    /// @notice Create a group with a random 9-digit encrypted key
    function createGroup(string calldata name) external returns (uint256 groupId) {
        if (bytes(name).length == 0) {
            revert EmptyName();
        }

        groupId = groupCount;
        groupCount += 1;

        euint32 randomPart = FHE.randEuint32(900_000_000);
        euint32 offset = FHE.asEuint32(100_000_000);
        euint32 groupKey = FHE.add(randomPart, offset);

        groups[groupId] = Group({
            name: name,
            creator: msg.sender,
            createdAt: block.timestamp,
            memberCount: 1,
            messageCount: 0,
            exists: true
        });

        groupKeys[groupId] = groupKey;
        groupMembers[groupId][msg.sender] = true;

        FHE.allowThis(groupKey);
        FHE.allow(groupKey, msg.sender);

        emit GroupCreated(groupId, msg.sender, name);
    }

    /// @notice Join an existing group and receive decryption permissions for its key
    function joinGroup(uint256 groupId) external {
        Group storage group = groups[groupId];
        if (!group.exists) {
            revert GroupNotFound(groupId);
        }
        if (groupMembers[groupId][msg.sender]) {
            revert AlreadyMember(msg.sender);
        }

        groupMembers[groupId][msg.sender] = true;
        group.memberCount += 1;

        FHE.allow(groupKeys[groupId], msg.sender);

        emit GroupJoined(groupId, msg.sender);
    }

    /// @notice Send an encrypted message to a group
    function sendMessage(uint256 groupId, string calldata ciphertext) external {
        Group storage group = groups[groupId];
        if (!group.exists) {
            revert GroupNotFound(groupId);
        }
        if (!groupMembers[groupId][msg.sender]) {
            revert NotMember(msg.sender);
        }
        if (bytes(ciphertext).length == 0) {
            revert EmptyMessage();
        }

        groupMessages[groupId].push(Message({sender: msg.sender, timestamp: block.timestamp, ciphertext: ciphertext}));
        group.messageCount += 1;

        emit MessageSent(groupId, group.messageCount - 1, msg.sender);
    }

    /// @notice Get group metadata and membership state for a viewer
    function getGroupInfo(
        uint256 groupId,
        address viewer
    )
        external
        view
        returns (
            string memory name,
            address creator,
            uint256 createdAt,
            uint256 memberCount,
            uint256 messageCount,
            bool isMember
        )
    {
        Group storage group = groups[groupId];
        if (!group.exists) {
            revert GroupNotFound(groupId);
        }

        return (
            group.name,
            group.creator,
            group.createdAt,
            group.memberCount,
            group.messageCount,
            groupMembers[groupId][viewer]
        );
    }

    /// @notice Get the encrypted group key handle
    function getGroupKey(uint256 groupId) external view returns (euint32) {
        if (!groups[groupId].exists) {
            revert GroupNotFound(groupId);
        }
        return groupKeys[groupId];
    }

    /// @notice Check membership for a given account
    function isMember(uint256 groupId, address account) external view returns (bool) {
        if (!groups[groupId].exists) {
            revert GroupNotFound(groupId);
        }
        return groupMembers[groupId][account];
    }

    /// @notice Get the number of messages in a group
    function getMessageCount(uint256 groupId) external view returns (uint256) {
        Group storage group = groups[groupId];
        if (!group.exists) {
            revert GroupNotFound(groupId);
        }
        return group.messageCount;
    }

    /// @notice Get a message by index
    function getMessage(
        uint256 groupId,
        uint256 messageIndex
    ) external view returns (address sender, uint256 timestamp, string memory ciphertext) {
        if (!groups[groupId].exists) {
            revert GroupNotFound(groupId);
        }
        if (messageIndex >= groupMessages[groupId].length) {
            revert MessageNotFound(groupId, messageIndex);
        }

        Message storage message = groupMessages[groupId][messageIndex];
        return (message.sender, message.timestamp, message.ciphertext);
    }
}
