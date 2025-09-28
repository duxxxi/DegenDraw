#!/usr/bin/env node
import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import {
    Keypair,
    Connection,
    LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { Jackpot } from "../tests/utils/idl/jackpot";  
import { JackpotInstructions, JackpotPDAs, sendTransaction } from "../tests/utils/jackpot-utils";
import fs from "fs";

const RPC_URL = "https://mainnet.helius-rpc.com/?api-key=3272c601-b388-4133-8820-f87a8d084330"

async function withdrawTreasury() {
    console.log("💰 Withdrawing funds from treasury...");
    console.log("🌐 RPC URL:", RPC_URL);

    // Set up connection and provider
    const connection = new Connection(RPC_URL, "confirmed");

    // Load admin keypair
    let admin: Keypair;
    try {
        const adminData = JSON.parse(fs.readFileSync("./deployer.json", "utf8"));
        admin = Keypair.fromSecretKey(new Uint8Array(adminData));
        console.log("Admin loaded:", admin.publicKey.toString());
    } catch (error) {
        console.error("Error loading admin keypair from deployer.json:", error.message);
        console.error("Please run 'npm run jackpot:init' first");
        process.exit(1);
    }

    // Create provider
    const wallet = new anchor.Wallet(admin);
    const provider = new anchor.AnchorProvider(connection, wallet, {
        commitment: "confirmed",
        preflightCommitment: "confirmed",
    });
    anchor.setProvider(provider);

    // Load program
    const program = anchor.workspace.Jackpot as Program<Jackpot>;
    console.log("📋 Program ID:", program.programId.toString());

    try {
        // Get treasury info
        const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
        const [treasuryPDA] = JackpotPDAs.deriveTreasuryPDA(program);
        
        const treasuryBalance = await connection.getBalance(treasuryPDA);
        console.log("💰 Treasury balance:", treasuryBalance / LAMPORTS_PER_SOL, "SOL");
        
        if (treasuryBalance === 0) {
            console.log("⚠️ Treasury is empty, nothing to withdraw");
            return;
        }

        // Get amount from command line argument or use full balance
        const amountArg = process.argv[2];
        let amount: number;
        
        if (amountArg) {
            amount = parseFloat(amountArg);
            if (isNaN(amount) || amount <= 0) {
                console.error("Invalid amount. Please provide a positive number in SOL");
                console.error("Usage: npx ts-node scripts/withdraw-treasury.ts [amount_in_sol]");
                process.exit(1);
            }
            if (amount > treasuryBalance / LAMPORTS_PER_SOL) {
                console.error("Amount exceeds treasury balance");
                process.exit(1);
            }
        } else {
            // Withdraw all funds
            amount = treasuryBalance / LAMPORTS_PER_SOL;
            console.log("No amount specified, withdrawing all funds");
        }

        const amountLamports = new BN(amount * LAMPORTS_PER_SOL);
        console.log("Withdrawing amount:", amount, "SOL");

        // Create withdraw instruction
        const instruction = await JackpotInstructions.withdrawTreasury(
            program,
            admin,
            amountLamports
        );

        const tx = await sendTransaction(connection, [instruction], [admin]);

        console.log("✅ Treasury withdrawal successful!");
        console.log("📝 Transaction:", tx);
        console.log("💰 Withdrawn amount:", amount, "SOL");
        
        // Show updated balances
        const updatedTreasuryBalance = await connection.getBalance(treasuryPDA);
        const adminBalance = await connection.getBalance(admin.publicKey);
        
        console.log("Updated balances:");
        console.log("  Treasury:", updatedTreasuryBalance / LAMPORTS_PER_SOL, "SOL");
        console.log("  Admin:", adminBalance / LAMPORTS_PER_SOL, "SOL");

    } catch (error) {
        console.error("Error withdrawing from treasury:", error.message);
        if (error.logs) {
            console.error("Program logs:", error.logs);
        }
        process.exit(1);
    }
}

// Show usage if help requested
if (process.argv.includes("--help") || process.argv.includes("-h")) {
    console.log("💰 Treasury Withdrawal Script");
    console.log("Usage: npx ts-node scripts/withdraw-treasury.ts [amount_in_sol]");
    console.log("");
    console.log("Arguments:");
    console.log("  amount_in_sol  - Amount to withdraw in SOL (optional, defaults to all funds)");
    console.log("");
    console.log("Examples:");
    console.log("  npx ts-node scripts/withdraw-treasury.ts        # Withdraw all funds");
    console.log("  npx ts-node scripts/withdraw-treasury.ts 1.5    # Withdraw 1.5 SOL");
    process.exit(0);
}

withdrawTreasury().catch(console.error);


