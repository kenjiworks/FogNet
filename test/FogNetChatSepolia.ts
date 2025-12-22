import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm, deployments } from "hardhat";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  alice: HardhatEthersSigner;
};

describe("FogNetChatSepolia", function () {
  let signers: Signers;
  let contractAddress: string;
  let step: number;
  let steps: number;

  function progress(message: string) {
    console.log(`${++step}/${steps} ${message}`);
  }

  before(async function () {
    if (fhevm.isMock) {
      console.warn(`This hardhat test suite can only run on Sepolia Testnet`);
      this.skip();
    }

    try {
      const deployment = await deployments.get("FogNetChat");
      contractAddress = deployment.address;
    } catch (e) {
      (e as Error).message += ". Call 'npx hardhat deploy --network sepolia'";
      throw e;
    }

    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { alice: ethSigners[0] };
  });

  beforeEach(async () => {
    step = 0;
    steps = 0;
  });

  it("creates a group and decrypts its key", async function () {
    steps = 5;
    this.timeout(4 * 40000);

    const contract = await ethers.getContractAt("FogNetChat", contractAddress);

    progress(`Reading group count...`);
    const groupCount = await contract.groupCount();
    const groupId = groupCount;

    progress(`Creating group...`);
    const tx = await contract.connect(signers.alice).createGroup("Sepolia Group");
    await tx.wait();

    progress(`Fetching encrypted key...`);
    const encryptedKey = await contract.getGroupKey(groupId);
    expect(encryptedKey).to.not.eq(ethers.ZeroHash);

    progress(`Decrypting key...`);
    const clearKey = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedKey,
      contractAddress,
      signers.alice,
    );
    progress(`Clear key: ${clearKey}`);

    expect(Number(clearKey)).to.be.greaterThanOrEqual(100_000_000);
  });
});
