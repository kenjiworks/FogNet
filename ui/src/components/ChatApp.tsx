import { useEffect, useMemo, useState } from 'react';
import { useAccount, useReadContract, useReadContracts } from 'wagmi';
import { Contract } from 'ethers';

import { CONTRACT_ABI, CONTRACT_ADDRESS } from '../config/contracts';
import { useEthersSigner } from '../hooks/useEthersSigner';
import { useZamaInstance } from '../hooks/useZamaInstance';
import { decryptMessage, encryptMessage } from '../utils/crypto';
import '../styles/ChatApp.css';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

type GroupInfo = {
  id: bigint;
  name: string;
  creator: string;
  createdAt: number;
  memberCount: number;
  messageCount: number;
  isMember: boolean;
};

type MessageItem = {
  index: bigint;
  sender: string;
  timestamp: number;
  ciphertext: string;
};

const toNumber = (value: unknown) => {
  if (typeof value === 'bigint') {
    return Number(value);
  }
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    return Number(value);
  }
  return 0;
};

const formatKey = (value: number) => {
  const raw = value.toString().padStart(9, '0');
  return `${raw.slice(0, 3)} ${raw.slice(3, 6)} ${raw.slice(6)}`;
};

const formatAddress = (value: string) => `${value.slice(0, 6)}...${value.slice(-4)}`;

const formatTime = (timestamp: number) =>
  new Date(timestamp * 1000).toLocaleString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    day: 'numeric',
  });

export function ChatApp() {
  const { address } = useAccount();
  const signerPromise = useEthersSigner();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();

  const [selectedGroupId, setSelectedGroupId] = useState<bigint | null>(null);
  const [createName, setCreateName] = useState('');
  const [messageDraft, setMessageDraft] = useState('');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [joiningGroupId, setJoiningGroupId] = useState<bigint | null>(null);
  const [decryptingGroupId, setDecryptingGroupId] = useState<bigint | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [groupKeys, setGroupKeys] = useState<Record<string, number>>({});
  const [decryptedMessages, setDecryptedMessages] = useState<Record<string, string>>({});
  const [messageErrors, setMessageErrors] = useState<Record<string, string>>({});

  const contractReady = CONTRACT_ADDRESS !== ZERO_ADDRESS;
  const viewer = address ?? ZERO_ADDRESS;

  const { data: groupCountData, refetch: refetchGroupCount } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'groupCount',
    query: {
      enabled: contractReady,
    },
  });

  const groupCount = groupCountData ? Number(groupCountData) : 0;

  const groupIds = useMemo(() => {
    return Array.from({ length: groupCount }, (_, index) => BigInt(index));
  }, [groupCount]);

  const {
    data: groupInfoData,
    refetch: refetchGroupInfos,
    isLoading: groupInfoLoading,
  } = useReadContracts({
    contracts: groupIds.map((groupId) => ({
      address: CONTRACT_ADDRESS,
      abi: CONTRACT_ABI,
      functionName: 'getGroupInfo',
      args: [groupId, viewer],
    })),
    query: {
      enabled: contractReady && groupIds.length > 0,
    },
  });

  const groups = useMemo<GroupInfo[]>(() => {
    if (!groupInfoData) {
      return [];
    }

    return groupInfoData
      .map((entry, index) => {
        if (!entry || entry.status === 'failure' || !entry.result) {
          return null;
        }

        const result = entry.result as unknown;
        if (!Array.isArray(result) || result.length < 6) {
          return null;
        }

        const [name, creator, createdAt, memberCount, messageCount, isMember] = result as [
          string,
          string,
          bigint,
          bigint,
          bigint,
          boolean,
        ];

        return {
          id: groupIds[index],
          name,
          creator,
          createdAt: toNumber(createdAt),
          memberCount: toNumber(memberCount),
          messageCount: toNumber(messageCount),
          isMember,
        };
      })
      .filter(Boolean) as GroupInfo[];
  }, [groupInfoData, groupIds]);

  useEffect(() => {
    if (selectedGroupId === null && groups.length > 0) {
      setSelectedGroupId(groups[0].id);
    }
  }, [groups, selectedGroupId]);

  useEffect(() => {
    setGroupKeys({});
    setDecryptedMessages({});
    setMessageErrors({});
  }, [address]);

  useEffect(() => {
    setMessageDraft('');
  }, [selectedGroupId]);

  const selectedGroup = useMemo(
    () => groups.find((group) => group.id === selectedGroupId) ?? null,
    [groups, selectedGroupId],
  );

  const { data: encryptedKey } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'getGroupKey',
    args: selectedGroupId !== null ? [selectedGroupId] : undefined,
    query: {
      enabled: contractReady && selectedGroupId !== null,
    },
  });

  const { data: messageCountData, refetch: refetchMessageCount } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'getMessageCount',
    args: selectedGroupId !== null ? [selectedGroupId] : undefined,
    query: {
      enabled: contractReady && selectedGroupId !== null,
    },
  });

  const messageCount = messageCountData ? Number(messageCountData) : 0;

  const messageIds = useMemo(() => {
    if (selectedGroupId === null) {
      return [];
    }
    return Array.from({ length: messageCount }, (_, index) => BigInt(index));
  }, [messageCount, selectedGroupId]);

  const { data: messageData, isLoading: messageLoading } = useReadContracts({
    contracts: messageIds.map((messageId) => ({
      address: CONTRACT_ADDRESS,
      abi: CONTRACT_ABI,
      functionName: 'getMessage',
      args: [selectedGroupId as bigint, messageId],
    })),
    query: {
      enabled: contractReady && messageIds.length > 0 && selectedGroupId !== null,
    },
  });

  const messages = useMemo<MessageItem[]>(() => {
    if (!messageData) {
      return [];
    }
    return messageData
      .map((entry, index) => {
        if (!entry || entry.status === 'failure' || !entry.result) {
          return null;
        }
        const result = entry.result as unknown;
        if (!Array.isArray(result) || result.length < 3) {
          return null;
        }

        const [sender, timestamp, ciphertext] = result as [string, bigint, string];
        return {
          index: messageIds[index],
          sender,
          timestamp: toNumber(timestamp),
          ciphertext,
        };
      })
      .filter(Boolean) as MessageItem[];
  }, [messageData, messageIds]);

  const selectedGroupKey = selectedGroupId !== null ? groupKeys[selectedGroupId.toString()] : undefined;

  const handleCreateGroup = async () => {
    if (!contractReady) {
      setStatusNote('Deploy the contract and update the app address first.');
      return;
    }
    if (!createName.trim()) {
      setStatusNote('Enter a group name first.');
      return;
    }
    if (!address || !signerPromise) {
      setStatusNote('Connect a wallet to create a group.');
      return;
    }

    setIsCreating(true);
    setStatusNote(null);

    try {
      const signer = await signerPromise;
      if (!signer) {
        throw new Error('Signer not available');
      }

      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const groupId = BigInt(groupCount);
      const tx = await contract.createGroup(createName.trim());
      await tx.wait();

      setCreateName('');
      setSelectedGroupId(groupId);
      await refetchGroupCount();
      await refetchGroupInfos();
      setStatusNote('Group created and ready for members.');
    } catch (error) {
      console.error('Failed to create group:', error);
      setStatusNote('Failed to create group. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleJoinGroup = async (groupId: bigint) => {
    if (!contractReady) {
      setStatusNote('Deploy the contract and update the app address first.');
      return;
    }
    if (!address || !signerPromise) {
      setStatusNote('Connect a wallet to join a group.');
      return;
    }

    setJoiningGroupId(groupId);
    setStatusNote(null);

    try {
      const signer = await signerPromise;
      if (!signer) {
        throw new Error('Signer not available');
      }

      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.joinGroup(groupId);
      await tx.wait();

      await refetchGroupInfos();
      setStatusNote('You have joined the group.');
    } catch (error) {
      console.error('Failed to join group:', error);
      setStatusNote('Failed to join the group.');
    } finally {
      setJoiningGroupId(null);
    }
  };

  const handleDecryptKey = async () => {
    if (!contractReady) {
      setStatusNote('Deploy the contract and update the app address first.');
      return;
    }
    if (!selectedGroup || !address || !instance || !signerPromise || !encryptedKey) {
      setStatusNote('Connect wallet and select a group to decrypt.');
      return;
    }

    const handle = typeof encryptedKey === 'string' ? encryptedKey : null;
    if (!handle) {
      setStatusNote('Encrypted key handle not available.');
      return;
    }

    setDecryptingGroupId(selectedGroup.id);
    setStatusNote(null);

    try {
      const keypair = instance.generateKeypair();
      const handleContractPairs = [
        {
          handle,
          contractAddress: CONTRACT_ADDRESS,
        },
      ];
      const startTimeStamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '10';
      const contractAddresses = [CONTRACT_ADDRESS];
      const eip712 = instance.createEIP712(keypair.publicKey, contractAddresses, startTimeStamp, durationDays);

      const signer = await signerPromise;
      if (!signer) {
        throw new Error('Signer not available');
      }

      const signature = await signer.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message,
      );

      const result = await instance.userDecrypt(
        handleContractPairs,
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        contractAddresses,
        address,
        startTimeStamp,
        durationDays,
      );

      const decryptedValue = result[handle];
      if (decryptedValue === undefined || decryptedValue === null) {
        throw new Error('Decryption result missing');
      }
      const clearKey = toNumber(decryptedValue);

      setGroupKeys((prev) => ({
        ...prev,
        [selectedGroup.id.toString()]: clearKey,
      }));
      setStatusNote('Group key unlocked.');
    } catch (error) {
      console.error('Failed to decrypt key:', error);
      setStatusNote('Unable to decrypt the group key.');
    } finally {
      setDecryptingGroupId(null);
    }
  };

  const handleSendMessage = async () => {
    if (!contractReady) {
      setStatusNote('Deploy the contract and update the app address first.');
      return;
    }
    if (!selectedGroup || selectedGroupId === null) {
      setStatusNote('Select a group to send a message.');
      return;
    }
    if (!selectedGroupKey) {
      setStatusNote('Decrypt the group key before sending messages.');
      return;
    }
    if (!messageDraft.trim()) {
      setStatusNote('Type a message first.');
      return;
    }
    if (!address || !signerPromise) {
      setStatusNote('Connect a wallet to send messages.');
      return;
    }

    setIsSending(true);
    setStatusNote(null);

    try {
      const ciphertext = await encryptMessage(messageDraft.trim(), selectedGroupKey);
      const signer = await signerPromise;
      if (!signer) {
        throw new Error('Signer not available');
      }

      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.sendMessage(selectedGroupId, ciphertext);
      await tx.wait();

      setMessageDraft('');
      await refetchMessageCount();
      await refetchGroupInfos();
      setStatusNote('Encrypted message sent to the group.');
    } catch (error) {
      console.error('Failed to send message:', error);
      setStatusNote('Message failed to send.');
    } finally {
      setIsSending(false);
    }
  };

  const handleDecryptMessage = async (message: MessageItem) => {
    if (!selectedGroupKey) {
      setStatusNote('Decrypt the group key first.');
      return;
    }

    const key = `${selectedGroupId?.toString()}:${message.index.toString()}`;
    setMessageErrors((prev) => ({ ...prev, [key]: '' }));

    try {
      const cleartext = await decryptMessage(message.ciphertext, selectedGroupKey);
      setDecryptedMessages((prev) => ({ ...prev, [key]: cleartext }));
    } catch (error) {
      console.error('Failed to decrypt message:', error);
      setMessageErrors((prev) => ({ ...prev, [key]: 'Decryption failed.' }));
    }
  };

  const keyPreview = selectedGroupKey ? formatKey(selectedGroupKey) : null;

  return (
    <main className="app-main">
      <section className="hero">
        <div className="hero-card">
          <div>
            <span className="hero-kicker">Encrypted group channels</span>
            <h2>Share a private key, keep the chat in the fog.</h2>
            <p className="hero-subtitle">
              Create a group, unlock the shared key with Zama, and encrypt every message before it hits the chain.
            </p>
          </div>
          <div className="hero-status">
            <div>
              <span className="status-label">Wallet</span>
              <span className="status-value">
                {address ? formatAddress(address) : 'Not connected'}
              </span>
            </div>
            <div>
              <span className="status-label">Zama relayer</span>
              <span className="status-value">
                {zamaLoading ? 'Initializing' : zamaError ? 'Unavailable' : 'Ready'}
              </span>
            </div>
            <div>
              <span className="status-label">Groups</span>
              <span className="status-value">{groupCount}</span>
            </div>
            <div>
              <span className="status-label">Contract</span>
              <span className="status-value">{contractReady ? 'Configured' : 'Missing address'}</span>
            </div>
          </div>
        </div>
        {statusNote ? <p className="status-note">{statusNote}</p> : null}
      </section>

      <section className="chat-layout">
        <aside className="panel group-panel">
          <div className="panel-header">
            <div>
              <h3>Groups</h3>
              <p>Create a space and invite members to unlock the key.</p>
            </div>
          </div>

          <div className="create-group">
            <input
              type="text"
              value={createName}
              onChange={(event) => setCreateName(event.target.value)}
              placeholder="Group name"
              className="text-input"
              maxLength={48}
            />
            <button
              type="button"
              className="primary-button"
              onClick={handleCreateGroup}
              disabled={isCreating}
            >
              {isCreating ? 'Creating...' : 'Create group'}
            </button>
          </div>

          <div className="group-list">
            {!contractReady && (
              <p className="muted">Deploy the contract on Sepolia to load groups.</p>
            )}
            {groupInfoLoading && <p className="muted">Loading groups...</p>}
            {contractReady && !groupInfoLoading && groups.length === 0 && (
              <p className="muted">No groups yet. Create one to begin.</p>
            )}
            {groups.map((group) => (
              <button
                type="button"
                key={group.id.toString()}
                className={`group-card ${selectedGroupId === group.id ? 'active' : ''}`}
                onClick={() => setSelectedGroupId(group.id)}
              >
                <div className="group-card-header">
                  <span>{group.name}</span>
                  {group.isMember ? <span className="pill">Member</span> : <span className="pill outline">Visitor</span>}
                </div>
                <div className="group-meta">
                  <span>{group.memberCount} members</span>
                  <span>{group.messageCount} messages</span>
                </div>
                <div className="group-meta muted">Created by {formatAddress(group.creator)}</div>
              </button>
            ))}
          </div>
        </aside>

        <section className="panel message-panel">
          {!selectedGroup && (
            <div className="empty-state">
              <h3>{contractReady ? 'Select a group' : 'Contract not configured'}</h3>
              <p>
                {contractReady
                  ? 'Pick a group from the left to see encrypted messages and unlock the key.'
                  : 'Deploy the contract on Sepolia and refresh the app to load groups.'}
              </p>
            </div>
          )}

          {selectedGroup && (
            <>
              <div className="panel-header">
                <div>
                  <h3>{selectedGroup.name}</h3>
                  <p>
                    Created {formatTime(selectedGroup.createdAt)} - {selectedGroup.memberCount} members
                  </p>
                </div>
                {!selectedGroup.isMember && (
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => handleJoinGroup(selectedGroup.id)}
                    disabled={joiningGroupId === selectedGroup.id}
                  >
                    {joiningGroupId === selectedGroup.id ? 'Joining...' : 'Join group'}
                  </button>
                )}
              </div>

              <div className="key-card">
                <div>
                  <h4>Group key</h4>
                  <p>
                    {selectedGroup.isMember
                      ? 'Decrypt the shared key once to unlock message encryption.'
                      : 'Join the group to access the encrypted key.'}
                  </p>
                </div>
                <div className="key-actions">
                  <div className="key-preview">{keyPreview ?? 'Locked'}</div>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={handleDecryptKey}
                    disabled={!selectedGroup.isMember || decryptingGroupId === selectedGroup.id}
                  >
                    {decryptingGroupId === selectedGroup.id ? 'Decrypting...' : 'Unlock key'}
                  </button>
                </div>
              </div>

              <div className="message-list">
                <div className="message-list-header">
                  <h4>Encrypted messages</h4>
                  <span className="muted">{messageCount} total</span>
                </div>

                {messageLoading && <p className="muted">Loading messages...</p>}
                {!messageLoading && messages.length === 0 && (
                  <p className="muted">No messages yet. Send the first encrypted note.</p>
                )}

                {messages.map((message) => {
                  const key = `${selectedGroupId?.toString()}:${message.index.toString()}`;
                  const decrypted = decryptedMessages[key];
                  const error = messageErrors[key];

                  return (
                    <div className="message-card" key={message.index.toString()}>
                      <div className="message-meta">
                        <span>{formatAddress(message.sender)}</span>
                        <span>{formatTime(message.timestamp)}</span>
                      </div>
                      <p className="ciphertext">{message.ciphertext}</p>
                      <div className="message-actions">
                        <button
                          type="button"
                          className="ghost-button"
                          onClick={() => handleDecryptMessage(message)}
                          disabled={!selectedGroupKey}
                        >
                          {decrypted ? 'Re-decrypt' : 'Decrypt message'}
                        </button>
                        {decrypted && <span className="decrypted">{decrypted}</span>}
                        {error && <span className="error-text">{error}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="composer">
                <textarea
                  value={messageDraft}
                  onChange={(event) => setMessageDraft(event.target.value)}
                  placeholder="Write a message to encrypt with the group key..."
                  rows={3}
                />
                <button
                  type="button"
                  className="primary-button"
                  onClick={handleSendMessage}
                  disabled={isSending || !selectedGroup?.isMember}
                >
                  {isSending ? 'Encrypting...' : 'Send encrypted message'}
                </button>
              </div>
            </>
          )}
        </section>
      </section>
    </main>
  );
}
