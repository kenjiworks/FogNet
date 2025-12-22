import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";
import fs from "node:fs";
import path from "node:path";

const FRONTEND_CONFIG_PATH = path.join(__dirname, "..", "ui", "src", "config", "contracts.ts");

function writeFrontendConfig(address: string, abi: unknown) {
  const contents = `export const CONTRACT_ADDRESS = '${address}';

export const CONTRACT_ABI = ${JSON.stringify(abi, null, 2)} as const;
`;

  fs.writeFileSync(FRONTEND_CONFIG_PATH, contents, { encoding: "utf-8" });
}

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployedFogNetChat = await deploy("FogNetChat", {
    from: deployer,
    log: true,
  });

  console.log(`FogNetChat contract: `, deployedFogNetChat.address);

  if (hre.network.name === "sepolia") {
    const deployment = await hre.deployments.get("FogNetChat");
    writeFrontendConfig(deployment.address, deployment.abi);
  }
};
export default func;
func.id = "deploy_fogNetChat"; // id required to prevent reexecution
func.tags = ["FogNetChat"];
