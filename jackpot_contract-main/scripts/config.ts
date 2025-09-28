import { Keypair, PublicKey } from "@solana/web3.js";
import fs from "fs";


export interface RoundMonitorConfig {
  adminKeypair: Keypair;
  vrfTreasury: Keypair;
  fulfillmentAuthority: Keypair;
  rpcUrl?: string;
  monitorInterval?: number; // in milliseconds, default 5000
}


export function loadConfig(): RoundMonitorConfig {
  let adminKeypair: Keypair;
  const adminKeypairPath = process.env.ADMIN_KEYPAIR_PATH || "/Users/ashatsitdikov/.config/solana/id.json";

  if (fs.existsSync(adminKeypairPath)) {
    const adminKeypairData = JSON.parse(fs.readFileSync(adminKeypairPath, "utf8"));
    adminKeypair = Keypair.fromSecretKey(new Uint8Array(adminKeypairData));
    console.log("Admin keypair loaded from file:", adminKeypairPath);
  } else {
    console.log("Admin keypair file not found, generating temporary keypair");
    adminKeypair = Keypair.generate();
    console.log("🔧 Temporary admin public key:", adminKeypair.publicKey.toString());
  }

  // Load fulfillment authority keypair
  let fulfillmentAuthority: Keypair;
  const fulfillmentKeypairPath = "./fulfillment.json"

  if (fs.existsSync(fulfillmentKeypairPath)) {
    const fulfillmentKeypairData = JSON.parse(fs.readFileSync(fulfillmentKeypairPath, "utf8"));
    fulfillmentAuthority = Keypair.fromSecretKey(new Uint8Array(fulfillmentKeypairData));
    console.log(" Fulfillment authority keypair loaded from file:", fulfillmentKeypairPath);
  } else {
    console.log(" Fulfillment authority keypair file not found, generating temporary keypair");
    fulfillmentAuthority = Keypair.generate();
    console.log("🔧 Temporary fulfillment authority public key:", fulfillmentAuthority.publicKey.toString());
  }

  let vrfTreasury: Keypair;
  const vrfTreasuryPath = "./vrf-treasury.json";

  const vrfTreasuryData = JSON.parse(fs.readFileSync(vrfTreasuryPath, "utf8"));
  vrfTreasury = Keypair.fromSecretKey(new Uint8Array(vrfTreasuryData));
  console.log("VRF Treasury keypair loaded from file:", vrfTreasuryPath);


  return {
    adminKeypair,
    vrfTreasury,
    fulfillmentAuthority,
    rpcUrl: process.env.RPC_URL,
    monitorInterval: process.env.MONITOR_INTERVAL ? parseInt(process.env.MONITOR_INTERVAL) : 5000
  };
}
