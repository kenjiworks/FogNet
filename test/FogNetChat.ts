import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

async function deployFixture() {
  const factory = await ethers.getContractFactory("FogNetChat");
  const contract = await factory.deploy();
  const contractAddress = await contract.getAddress();

  return { contract, contractAddress };
}

describe("FogNetChat", function () {
  let signers: Signers;

  before(async function () {
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: ethSigners[0], alice: ethSigners[1], bob: ethSigners[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn(`This hardhat test suite cannot run on Sepolia Testnet`);
      this.skip();
    }
  });

  it("creates a group and lets the creator decrypt the key", async function () {
    const { contract, contractAddress } = await deployFixture();

    const tx = await contract.connect(signers.alice).createGroup("Alpha");
    await tx.wait();

    const encryptedKey = await contract.getGroupKey(0);
    const clearKey = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedKey,
      contractAddress,
      signers.alice,
    );

    const clearKeyNumber = Number(clearKey);
    expect(clearKeyNumber).to.be.greaterThanOrEqual(100_000_000);
    expect(clearKeyNumber).to.be.lessThanOrEqual(999_999_999);

    const info = await contract.getGroupInfo(0, signers.alice.address);
    expect(info[0]).to.eq("Alpha");
    expect(info[1]).to.eq(signers.alice.address);
    expect(info[3]).to.eq(1n);
    expect(info[4]).to.eq(0n);
    expect(info[5]).to.eq(true);
  });

  it("allows a member to join and decrypt the key", async function () {
    const { contract, contractAddress } = await deployFixture();

    await (await contract.connect(signers.alice).createGroup("Beta")).wait();
    await (await contract.connect(signers.bob).joinGroup(0)).wait();

    const encryptedKey = await contract.getGroupKey(0);
    const clearKey = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedKey,
      contractAddress,
      signers.bob,
    );

    expect(Number(clearKey)).to.be.greaterThanOrEqual(100_000_000);
  });

  it("stores encrypted messages from members", async function () {
    const { contract } = await deployFixture();

    await (await contract.connect(signers.alice).createGroup("Gamma")).wait();
    await (await contract.connect(signers.alice).sendMessage(0, "ciphertext-base64")).wait();

    const messageCount = await contract.getMessageCount(0);
    expect(messageCount).to.eq(1n);

    const message = await contract.getMessage(0, 0);
    expect(message[0]).to.eq(signers.alice.address);
    expect(message[2]).to.eq("ciphertext-base64");
  });

  it("rejects messages from non-members", async function () {
    const { contract } = await deployFixture();

    await (await contract.connect(signers.alice).createGroup("Delta")).wait();
    await expect(contract.connect(signers.bob).sendMessage(0, "ciphertext-base64"))
      .to.be.revertedWithCustomError(contract, "NotMember")
      .withArgs(signers.bob.address);
  });
});
