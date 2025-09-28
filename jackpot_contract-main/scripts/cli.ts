#!/usr/bin/env node
import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import {
    Keypair,
    PublicKey,
    Connection,
    LAMPORTS_PER_SOL,
    clusterApiUrl,
} from "@solana/web3.js";
import {
    Orao,
    InitBuilder,
    FulfillBuilder,
} from "@orao-network/solana-vrf";
import { Jackpot } from "../tests/utils/idl/jackpot";
import { JackpotInstructions, JackpotPDAs, sendTransaction } from "../tests/utils/jackpot-utils";
import fs from "fs";

const RPC_URL = "https://mainnet.helius-rpc.com/?api-key=3272c601-b388-4133-8820-f87a8d084330"

async function initializeJackpot() {
    console.log("🎰 Initializing Jackpot with VRF...");
    console.log("🌐 RPC URL:", RPC_URL);

    const connection = new Connection(RPC_URL, "confirmed");

    let admin: Keypair;
    let bot: Keypair;
    try {
        const adminData = JSON.parse(fs.readFileSync("./deployer.json", "utf8"));
        const botData = JSON.parse(fs.readFileSync("./bot.json", "utf8"));
        bot = Keypair.fromSecretKey(new Uint8Array(botData));
        admin = Keypair.fromSecretKey(new Uint8Array(adminData));
        console.log("Admin loaded from deployer.json:", admin.publicKey.toString());
    } catch (error) {
        console.log("deployer.json not found, generating new admin keypair...");
        admin = Keypair.generate();
        fs.writeFileSync("./deployer.json", JSON.stringify(Array.from(admin.secretKey)));
        console.log("New admin keypair generated:", admin.publicKey.toString());
    }

    const wallet = new anchor.Wallet(admin);
    const provider = new anchor.AnchorProvider(connection, wallet, {
        commitment: "confirmed",
        preflightCommitment: "confirmed",
    });
    anchor.setProvider(provider);

    const program = anchor.workspace.Jackpot as Program<Jackpot>;

    try {
        // Initialize Jackpot Config
        console.log("\nInitializing Jackpot Config...");
        const ticketPrice = new BN(LAMPORTS_PER_SOL * 0.1);
        const ticketsPerRound = new BN(5);
        const roundDuration = new BN(3600);

        const instruction = await JackpotInstructions.initializeConfig(
            program,
            admin,
            bot.publicKey,
            ticketPrice,
            ticketsPerRound,
            roundDuration
        );

        const tx = await sendTransaction(connection, [instruction], [admin]);
        console.log("Jackpot Config initialized successfully!");
        console.log("Transaction:", tx);
        console.log("Ticket Price:", ticketPrice.toNumber() / LAMPORTS_PER_SOL, "SOL");
        console.log("Tickets per Round:", ticketsPerRound.toNumber());
        console.log("Round Duration:", roundDuration.toNumber(), "seconds");

    } catch (error) {
        console.log("Jackpot Config already initialized or error:", error.message);
    }

    console.log("\nInitialization complete!");
    console.log("Program ID:", program.programId.toString());
    console.log("Admin:", admin.publicKey.toString());
}

async function startRound() {
    console.log("Starting new Jackpot round...");
    console.log("RPC URL:", RPC_URL);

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
        // Get current config to check state
        const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
        const configAccount = await program.account.config.fetch(configPDA);
        console.log("📊 Current round number:", configAccount.currentRound.toNumber());

        // Check if current round is active
        const currentRoundNumber = configAccount.currentRound.toNumber();
        const [currentRoundPDA] = JackpotPDAs.deriveRoundPDA(program, currentRoundNumber);

        try {
            const currentRoundAccount = await program.account.round.fetch(currentRoundPDA);
            if (currentRoundAccount.isActive) {
                console.log("Current round is already active!");
                console.log("Tickets sold:", currentRoundAccount.ticketsSold.toNumber());
                console.log("Started at:", new Date(currentRoundAccount.startTime.toNumber() * 1000).toLocaleString());
                return;
            }
        } catch (error) {
            // Round doesn't exist yet, which is fine
            console.log("📝 No current round found, starting new round...");
        }

        // Start new round
        const instruction = await JackpotInstructions.startRound(program, admin);
        const tx = await sendTransaction(connection, [instruction], [admin]);

        console.log("✅ Round started successfully!");
        console.log("📝 Transaction:", tx);

        // Fetch and display round info
        const updatedConfigAccount = await program.account.config.fetch(configPDA);
        const newRoundNumber = updatedConfigAccount.currentRound.toNumber();
        const [newRoundPDA] = JackpotPDAs.deriveRoundPDA(program, newRoundNumber);
        const newRoundAccount = await program.account.round.fetch(newRoundPDA);

        console.log("Round Details:");
        console.log("  Round Number:", newRoundNumber);
        console.log("  Round PDA:", newRoundPDA.toString());
        console.log("  Is Active:", newRoundAccount.isActive);
        console.log("  Is Finalized:", newRoundAccount.isFinalized);
        console.log("  Tickets Sold:", newRoundAccount.ticketsSold.toNumber());
        console.log("  Ticket Price:", newRoundAccount.ticketPrice.toNumber() / LAMPORTS_PER_SOL, "SOL");
        console.log("  Start Time:", new Date(newRoundAccount.startTime.toNumber() * 1000).toLocaleString());

    } catch (error) {
        console.error("Error starting round:", error.message);
        if (error.logs) {
            console.error("Program logs:", error.logs);
        }
        process.exit(1);
    }
}

async function endRound() {
    console.log("🏁 Ending current Jackpot round...");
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
        // Get current config and round info
        const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
        const configAccount = await program.account.config.fetch(configPDA);
        const currentRoundNumber = configAccount.currentRound.toNumber();
        const [currentRoundPDA] = JackpotPDAs.deriveRoundPDA(program, currentRoundNumber);

        console.log("📊 Current round number:", currentRoundNumber);

        // Check if current round exists and is active
        const currentRoundAccount = await program.account.round.fetch(currentRoundPDA);
        if (!currentRoundAccount.isActive) {
            console.log("⚠️  Current round is not active!");
            console.log("🎟️  Is Finalized:", currentRoundAccount.isFinalized);
            return;
        }

        console.log("Tickets sold:", currentRoundAccount.ticketsSold.toNumber());
        console.log("Started at:", new Date(currentRoundAccount.startTime.toNumber() * 1000).toLocaleString());

        // End round with VRF request
        const instruction = await JackpotInstructions.endRound(program, admin, new PublicKey("9ZTHWWZDpB36UFe1vszf2KEpt83vwi27jDqtHQ7NSXyR"));
        const tx = await sendTransaction(connection, [instruction], [admin], { skipPreflight: true });

        console.log("✅ Round ended successfully!");
        console.log("📝 Transaction:", tx);
        console.log("🎲 VRF randomness requested");

        // Fetch updated round info
        const updatedRoundAccount = await program.account.round.fetch(currentRoundPDA);
        console.log("Updated Round Status:");
        console.log("  Is Active:", updatedRoundAccount.isActive);
        console.log("  Is Finalized:", updatedRoundAccount.isFinalized);
        console.log("  VRF Seed:", updatedRoundAccount.vrfSeed.slice(0, 8).join(","), "...");

    } catch (error) {
        console.error("Error ending round:", error.message);
        if (error.logs) {
            console.error("Program logs:", error.logs);
        }
        process.exit(1);
    }
}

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
        const amountArg = process.argv[3];
        let amount: number;
        
        if (amountArg) {
            amount = parseFloat(amountArg);
            if (isNaN(amount) || amount <= 0) {
                console.error("Invalid amount. Please provide a positive number in SOL");
                process.exit(1);
            }
            if (amount > treasuryBalance / LAMPORTS_PER_SOL) {
                console.error("Amount exceeds treasury balance");
                process.exit(1);
            }
        } else {
            // Withdraw all funds
            amount = treasuryBalance / LAMPORTS_PER_SOL;
        }

        const amountLamports = new anchor.BN(amount * LAMPORTS_PER_SOL);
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

async function updateConfig() {
    console.log("⚙️ Updating Jackpot configuration...");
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
        // Get current config
        const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
        const configAccount = await program.account.config.fetch(configPDA);
        
        console.log("\nCurrent configuration:");
        console.log("  Ticket Price:", configAccount.ticketPrice.toNumber() / LAMPORTS_PER_SOL, "SOL");
        console.log("  Tickets per Round:", configAccount.ticketsPerRound.toNumber());
        console.log("  Round Duration:", configAccount.roundDuration.toNumber(), "seconds");
        console.log("  Admin:", configAccount.admin.toString());
        console.log("  Bot:", configAccount.bot.toString());

        // Parse command line arguments
        const ticketPriceArg = process.argv[3]; // --ticket-price 0.05
        const ticketsPerRoundArg = process.argv[4]; // --tickets-per-round 10
        const roundDurationArg = process.argv[5]; // --round-duration 7200

        let ticketPrice: anchor.BN | undefined;
        let ticketsPerRound: anchor.BN | undefined;
        let roundDuration: anchor.BN | undefined;

        // Parse ticket price (in SOL)
        if (ticketPriceArg && !isNaN(parseFloat(ticketPriceArg))) {
            const priceInSol = parseFloat(ticketPriceArg);
            if (priceInSol > 0) {
                ticketPrice = new anchor.BN(priceInSol * LAMPORTS_PER_SOL);
                console.log("New ticket price:", priceInSol, "SOL");
            }
        }

        // Parse tickets per round
        if (ticketsPerRoundArg && !isNaN(parseInt(ticketsPerRoundArg))) {
            const tickets = parseInt(ticketsPerRoundArg);
            if (tickets > 0) {
                ticketsPerRound = new anchor.BN(tickets);
                console.log("New tickets per round:", tickets);
            }
        }

        // Parse round duration (in seconds)
        if (roundDurationArg && !isNaN(parseInt(roundDurationArg))) {
            const duration = parseInt(roundDurationArg);
            if (duration > 0) {
                roundDuration = new anchor.BN(duration);
                console.log("New round duration:", duration, "seconds");
            }
        }

        // Check if any parameters were provided
        if (!ticketPrice && !ticketsPerRound && !roundDuration) {
            console.log("No valid parameters provided. Usage:");
            console.log("  npm run cli update-config <ticket_price_sol> <tickets_per_round> <round_duration_seconds>");
            console.log("  Example: npm run cli update-config 0.05 10 7200");
            return;
        }

        // Create update instruction
        const instruction = await JackpotInstructions.updateConfigInstruction(
            program,
            admin,
            ticketPrice,
            ticketsPerRound,
            roundDuration
        );

        const tx = await sendTransaction(connection, [instruction], [admin]);

        console.log("✅ Configuration updated successfully!");
        console.log("📝 Transaction:", tx);

        // Show updated config
        const updatedConfigAccount = await program.account.config.fetch(configPDA);
        console.log("\nUpdated configuration:");
        console.log("  Ticket Price:", updatedConfigAccount.ticketPrice.toNumber() / LAMPORTS_PER_SOL, "SOL");
        console.log("  Tickets per Round:", updatedConfigAccount.ticketsPerRound.toNumber());
        console.log("  Round Duration:", updatedConfigAccount.roundDuration.toNumber(), "seconds");

    } catch (error) {
        console.error("Error updating configuration:", error.message);
        if (error.logs) {
            console.error("Program logs:", error.logs);
        }
        process.exit(1);
    }
}

async function setAdmin() {
    console.log("👤 Updating admin for Jackpot...");
    console.log("🌐 RPC URL:", RPC_URL);

    // Set up connection and provider
    const connection = new Connection(RPC_URL, "confirmed");

    // Load current admin keypair
    let admin: Keypair;
    try {
        const adminData = JSON.parse(fs.readFileSync("./deployer.json", "utf8"));
        admin = Keypair.fromSecretKey(new Uint8Array(adminData));
        console.log("Current admin loaded:", admin.publicKey.toString());
    } catch (error) {
        console.error("Error loading admin keypair from deployer.json:", error.message);
        console.error("Please run 'npm run jackpot:init' first");
        process.exit(1);
    }

    // Get new admin public key from argument
    const newAdminArg = process.argv[3];
    if (!newAdminArg) {
        console.error("Please provide new admin public key:");
        console.error("  npm run cli set-admin <new_admin_pubkey>");
        process.exit(1);
    }

    let newAdminPubkey: PublicKey;
    try {
        newAdminPubkey = new PublicKey(newAdminArg);
        console.log("New admin:", newAdminPubkey.toString());
    } catch (error) {
        console.error("Invalid public key:", newAdminArg);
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
        // Get current config
        const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
        const configAccount = await program.account.config.fetch(configPDA);
        
        console.log("Current admin:", configAccount.admin.toString());

        // Create update instruction to change admin
        const instruction = await JackpotInstructions.updateConfigInstruction(
            program,
            admin,
            undefined, // ticket price
            undefined, // tickets per round
            undefined, // round duration
            newAdminPubkey // new admin
        );

        const tx = await sendTransaction(connection, [instruction], [admin]);

        console.log("✅ Admin updated successfully!");
        console.log("📝 Transaction:", tx);
        console.log("👤 New admin:", newAdminPubkey.toString());
        
        console.log("⚠️ Note: You should update deployer.json with the new admin's keypair for future operations");

    } catch (error) {
        console.error("Error updating admin:", error.message);
        if (error.logs) {
            console.error("Program logs:", error.logs);
        }
        process.exit(1);
    }
}

async function main() {
    const command = process.argv[2];

    switch (command) {
        case "init":
            await initializeJackpot();
            break;
        case "start-round":
            await startRound();
            break;
        case "end-round":
            await endRound();
            break;
        case "withdraw-treasury":
            await withdrawTreasury();
            break;
        case "update-config":
            await updateConfig();
            break;
        case "set-admin":
            await setAdmin();
            break;

        case "help":
        default:
            console.log("🎰 Jackpot CLI Commands:");
            console.log("  init            - Initialize Jackpot with VRF");
            console.log("  start-round     - Start a new round");
            console.log("  end-round       - End current round and request VRF");
            console.log("  withdraw-treasury [amount] - Withdraw funds from treasury (amount in SOL, optional)");
            console.log("  update-config <price> <tickets> <duration> - Update configuration parameters");
            console.log("                    price: ticket price in SOL");
            console.log("                    tickets: max tickets per round");
            console.log("                    duration: round duration in seconds");
            console.log("  set-admin <pubkey> - Change program admin to new public key");
            console.log("  help            - Show this help message");
            console.log("\nExamples:");
            console.log("  npm run cli update-config 0.05 10 7200  # Set price to 0.05 SOL, 10 tickets, 2 hours");
            console.log("  npm run cli set-admin 9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM");
            console.log("\nEnvironment Variables:");
            console.log("  CLUSTER - Solana cluster (default: devnet)");
            console.log("  RPC_URL - Custom RPC URL");
            break;
    }
}

main().catch(console.error);
