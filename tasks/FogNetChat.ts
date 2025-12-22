import { FhevmType } from "@fhevm/hardhat-plugin";
import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

/**
 * Local tutorial (--network localhost)
 * ===================================
 * 1. Start a local node
 *    npx hardhat node
 *
 * 2. Deploy the FogNetChat contract
 *    npx hardhat --network localhost deploy
 *
 * 3. Interact with the contract
 *    npx hardhat --network localhost task:create-group --name "Alpha"
 *    npx hardhat --network localhost task:join-group --group 0
 *    npx hardhat --network localhost task:decrypt-key --group 0
 *    npx hardhat --network localhost task:send-message --group 0 --ciphertext "base64"
 *
 * Sepolia tutorial (--network sepolia)
 * ===================================
 * npx hardhat --network sepolia deploy
 * npx hardhat --network sepolia task:create-group --name "Alpha"
 * npx hardhat --network sepolia task:decrypt-key --group 0
 */

task("task:address", "Prints the FogNetChat address").setAction(async function (_taskArguments: TaskArguments, hre) {
  const { deployments } = hre;
  const deployment = await deployments.get("FogNetChat");
  console.log("FogNetChat address is " + deployment.address);
});

task("task:create-group", "Create a new group")
  .addParam("name", "Group name")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;
    const deployment = await deployments.get("FogNetChat");
    const signers = await ethers.getSigners();

    const contract = await ethers.getContractAt("FogNetChat", deployment.address);
    const tx = await contract.connect(signers[0]).createGroup(taskArguments.name);
    console.log(`Wait for tx:${tx.hash}...`);
    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);
  });

task("task:join-group", "Join a group and get key access")
  .addParam("group", "Group id")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;
    const deployment = await deployments.get("FogNetChat");
    const signers = await ethers.getSigners();

    const contract = await ethers.getContractAt("FogNetChat", deployment.address);
    const tx = await contract.connect(signers[0]).joinGroup(taskArguments.group);
    console.log(`Wait for tx:${tx.hash}...`);
    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);
  });

task("task:group-info", "Print group info")
  .addParam("group", "Group id")
  .addOptionalParam("viewer", "Viewer address (defaults to first signer)")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;
    const deployment = await deployments.get("FogNetChat");
    const signers = await ethers.getSigners();
    const viewer = taskArguments.viewer || signers[0].address;

    const contract = await ethers.getContractAt("FogNetChat", deployment.address);
    const info = await contract.getGroupInfo(taskArguments.group, viewer);
    console.log("name:", info[0]);
    console.log("creator:", info[1]);
    console.log("createdAt:", info[2].toString());
    console.log("memberCount:", info[3].toString());
    console.log("messageCount:", info[4].toString());
    console.log("isMember:", info[5]);
  });

task("task:decrypt-key", "Decrypt the group key for the caller")
  .addParam("group", "Group id")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments, fhevm } = hre;
    await fhevm.initializeCLIApi();

    const deployment = await deployments.get("FogNetChat");
    const signers = await ethers.getSigners();
    const contract = await ethers.getContractAt("FogNetChat", deployment.address);

    const encryptedKey = await contract.getGroupKey(taskArguments.group);
    const clearKey = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedKey,
      deployment.address,
      signers[0],
    );
    console.log(`Encrypted key: ${encryptedKey}`);
    console.log(`Clear key: ${clearKey}`);
  });

task("task:send-message", "Send an encrypted message")
  .addParam("group", "Group id")
  .addParam("ciphertext", "Encrypted message payload (base64)")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;
    const deployment = await deployments.get("FogNetChat");
    const signers = await ethers.getSigners();

    const contract = await ethers.getContractAt("FogNetChat", deployment.address);
    const tx = await contract.connect(signers[0]).sendMessage(taskArguments.group, taskArguments.ciphertext);
    console.log(`Wait for tx:${tx.hash}...`);
    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);
  });
