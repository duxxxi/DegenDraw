#!/usr/bin/env node
import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import {
    Keypair,
    PublicKey,
    Connection,
    LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import {
    Orao,
    FulfillBuilder,
} from "@orao-network/solana-vrf";
import { Jackpot } from "../tests/utils/idl/jackpot";
import idl from "../tests/utils/idl/jackpot.json";  
import { JackpotInstructions, JackpotPDAs, sendTransaction } from "../tests/utils/jackpot-utils";
import fs from "fs";
import nacl from "tweetnacl";
import bs58 from "bs58";

// Configuration
const CLUSTER = process.env.CLUSTER || "devnet";
const RPC_URL = "https://mainnet.helius-rpc.com/?api-key=3272c601-b388-4133-8820-f87a8d084330";

// Bot configuration
const MONITOR_INTERVAL = 5000; // Check every 5 seconds like round-monitor
const DELAY_BETWEEN_ACTIONS = 1000; // 2 seconds delay between actions
const MAX_RETRIES = 3;

interface RoundInfo {
    publicKey: PublicKey;
    roundNumber: number;
    ticketsSold: number;
    maxTickets: number;
    isActive: boolean;
    isFinalized: boolean;
}

class JackpotBot {
    private connection: Connection;
    private program: Program<Jackpot>;
    private vrf: Orao;
    private admin: Keypair;
    private fulfillmentAuthority: Keypair;
    private isRunning: boolean = false;

    constructor() {
        this.connection = new Connection(RPC_URL, "confirmed");
        this.loadKeypairs();
        this.setupProgram();
    }

    private loadKeypairs() {
        try {
            // Load admin keypair
            const adminData = JSON.parse(fs.readFileSync("./bot.json", "utf8"));
            this.admin = Keypair.fromSecretKey(new Uint8Array(adminData));
            console.log("👑 Admin loaded:", this.admin.publicKey.toString());

        } catch (error) {
            console.error("❌ Error loading keypairs:", error.message);
            console.error("💡 Please run 'npm run jackpot:init' first");
            process.exit(1);
        }
    }

    private setupProgram() {
        const wallet = new anchor.Wallet(this.admin);
        const provider = new anchor.AnchorProvider(this.connection, wallet, {
            commitment: "confirmed",
            preflightCommitment: "confirmed",
        });
        anchor.setProvider(provider);

        this.program = new Program<Jackpot>(idl, provider);
        this.vrf = new Orao(provider);
        console.log("📋 Program ID:", this.program.programId.toString());
    }

    private async sleep(ms: number) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    private async retryOperation<T>(
        operation: () => Promise<T>,
        operationName: string,
        maxRetries: number = MAX_RETRIES
    ): Promise<T | null> {
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                console.log(`🔄 ${operationName} (attempt ${attempt}/${maxRetries})`);
                const result = await operation();
                console.log(`✅ ${operationName} successful!`);
                return result;
            } catch (error) {
                console.error(`❌ ${operationName} failed (attempt ${attempt}/${maxRetries}):`, error.message);
                if (attempt < maxRetries) {
                    await this.sleep(DELAY_BETWEEN_ACTIONS * attempt);
                }
            }
        }
        console.error(`💥 ${operationName} failed after ${maxRetries} attempts`);
        return null;
    }

    private async getAllRounds(): Promise<RoundInfo[]> {
        const [configPDA] = JackpotPDAs.deriveConfigPDA(this.program);
        const configAccount = await this.program.account.config.fetch(configPDA);
        const currentRoundNumber = configAccount.currentRound.toNumber();
        const maxTicketsPerRound = configAccount.ticketsPerRound.toNumber();
        const rounds: RoundInfo[] = [];
        if (currentRoundNumber === 0) {
            const [roundPDA] = JackpotPDAs.deriveRoundPDA(this.program, 0);
            const roundAccount = await this.program.account.round.fetch(roundPDA);

            rounds.push({
                publicKey: roundPDA,
                roundNumber: 0,
                ticketsSold: roundAccount.ticketsSold.toNumber(),
                maxTickets: maxTicketsPerRound,
                isActive: roundAccount.isActive,
                isFinalized: roundAccount.isFinalized,
            });
        }
        for (let i = Math.max(1, currentRoundNumber - 2); i <= currentRoundNumber; i++) {
            try {
                const [roundPDA] = JackpotPDAs.deriveRoundPDA(this.program, i);
                const roundAccount = await this.program.account.round.fetch(roundPDA);

                rounds.push({
                    publicKey: roundPDA,
                    roundNumber: i,
                    ticketsSold: roundAccount.ticketsSold.toNumber(),
                    maxTickets: maxTicketsPerRound,
                    isActive: roundAccount.isActive,
                    isFinalized: roundAccount.isFinalized,
                });
            } catch (error) {
                // Round doesn't exist yet, skip
                console.log(`📝 Round ${i} doesn't exist yet`);
            }
        }

        return rounds;
    }

    private isRoundFull(round: RoundInfo): boolean {
        return round.ticketsSold >= round.maxTickets;
    }

    private async processFullRound(round: RoundInfo) {
        console.log(`🏁 Round ${round.roundNumber} is full! Processing...`);

        return this.retryOperation(async () => {
            const instruction = await JackpotInstructions.endRound(
                this.program,
                this.admin,
                new PublicKey("9ZTHWWZDpB36UFe1vszf2KEpt83vwi27jDqtHQ7NSXyR")
            );

            const tx = await sendTransaction(
                this.connection,
                [instruction],
                [this.admin],
                { skipPreflight: true }
            );
            await this.sleep(2000);
            console.log(`📝 Round ${round.roundNumber} ended. Tx: ${tx.slice(0, 16)}...`);

            await this.finalizeRound(round.roundNumber);

            return tx;
        }, `Processing full round ${round.roundNumber}`);
    }

    private async tryFinalizeRound(round: RoundInfo) {
        console.log(`🔍 Checking round ${round.roundNumber} for finalization...`);

        return this.retryOperation(async () => {

            try {
                console.log(`✅ VRF fulfilled for round ${round.roundNumber}, finalizing...`);
                await this.finalizeRound(round.roundNumber);
                return true;
                // }
            } catch (error) {
                console.log(`⏳ VRF not fulfilled yet for round ${round.roundNumber}`);
                return false;
            }

            return false;
        }, `Finalizing round ${round.roundNumber}`);
    }

    private async finalizeRound(roundNumber: number) {
        const instruction = await JackpotInstructions.finalizeRound(
            this.program,
            this.admin,
            roundNumber
        );
        const startInstruction = await JackpotInstructions.startRound(this.program, this.admin, true);

        const tx = await sendTransaction(
            this.connection,
            [instruction, startInstruction],
            [this.admin]
        );

        console.log(`✅ Round ${roundNumber} finalized! Tx: ${tx.slice(0, 16)}...`);

        for (let i = 0; i < 10; i++) {
            if (await this.claimAllWinnings(roundNumber)) {
                return true;
            }
        }
    }


    private async startNewRound() {
        return this.retryOperation(async () => {
            console.log("🚀 Starting new round...");
            const instruction = await JackpotInstructions.startRound(this.program, this.admin);
            const tx = await sendTransaction(this.connection, [instruction], [this.admin]);
            console.log(`✅ New round started! Tx: ${tx.slice(0, 16)}...`);
            return tx;
        }, "Starting new round");
    }

    private async getTicketsForRound(roundNumber: number): Promise<any[]> {
        try {
            // Prepare round number as little-endian 8 bytes buffer
            const roundNumberBuffer = Buffer.alloc(8)
            roundNumberBuffer.writeUInt32LE(roundNumber, 0) // Write lower 32 bits
            roundNumberBuffer.writeUInt32LE(0, 4) // Write upper 32 bits (always 0 for reasonable round numbers)


            const accounts = await this.connection.getProgramAccounts(this.program.programId, {
                filters: [
                    {
                        memcmp: {
                            offset: 0, // discriminator check for ticket accounts
                            bytes: bs58.encode(Buffer.from([41, 228, 24, 165, 78, 90, 235, 200])) // ticket discriminator
                        }
                    },

                    {
                        memcmp: {
                            offset: 41, // roundNumber field offset (discriminator 8 + owner 32 + isChecked 1 + isWinner 1)
                            bytes: bs58.encode(roundNumberBuffer) // roundNumber as little-endian 8 bytes
                        }
                    }
                ]
            });
            console.log("accounts", accounts);
            return accounts.map(account => ({
                publicKey: account.pubkey,
                account: this.program.coder.accounts.decode("ticket", account.account.data)
            }));

        } catch (error) {
            console.error(`❌ Error fetching tickets for round ${roundNumber}:`, error.message);
            return [];
        }
    }

    private async claimAllWinnings(roundNumber: number) {
        console.log(`🏆 Claiming winnings for round ${roundNumber}...`);

        try {
            const [roundPDA] = JackpotPDAs.deriveRoundPDA(this.program, roundNumber);
            const roundData = await this.program.account.round.fetch(roundPDA);
            const winningTicketNumber = roundData.winningTicketNumber.toNumber();

            console.log(`🎯 Winning ticket number for round ${roundNumber}: ${winningTicketNumber}`);

            // Fetch tickets for this round using the new helper method
            const roundTickets = await this.getTicketsForRound(roundNumber);

            console.log(`🎫 Found ${roundTickets.length} tickets in round ${roundNumber}`);

            if (roundTickets.length === 0) {
                console.log("⚠️  No tickets found for round", roundNumber);
                return;
            }

            // Find the winning ticket
            const winningTicket = roundTickets.find(t =>
                t.account.ticketNumber.toNumber() === winningTicketNumber
            );

            if (!winningTicket) {
                console.log(`⚠️  No winning ticket found with number ${winningTicketNumber} in round ${roundNumber}`);
                return;
            }

            console.log(`🏆 Found winning ticket! Owner: ${winningTicket.account.owner.toString().slice(0, 8)}...`);

            try {


                const claimInstruction = await this.program.methods
                    .claimWinnings()
                    .accounts({
                        ticket: winningTicket.publicKey,
                        winner: winningTicket.account.owner,
                        sender: this.admin.publicKey,
                        // @ts-ignore
                        round: roundPDA,
                    })
                    .signers([this.admin])
                    .instruction();

                const tx = await sendTransaction(
                    this.connection,
                    [claimInstruction],
                    [this.admin],
                    { skipPreflight: true }
                );

                console.log(`✅ Winnings claimed for ticket ${winningTicketNumber}! Tx: ${tx.slice(0, 16)}...`);

                // Calculate and display winning amount
                const winningAmount = roundData.ticketPrice.toNumber() * (roundData.ticketsSold.toNumber() - 1);
                console.log(`💰 Winning amount: ${winningAmount / LAMPORTS_PER_SOL} SOL`);
                return true;
            } catch (error) {
                console.log(`❌ Error claiming winnings for ticket ${winningTicketNumber}:`, error.message);
                return false;
            }


        } catch (error) {
            console.error(`❌ Error claiming winnings for round ${roundNumber}:`, error.message);
            return false;
        }
    }

    private async checkAndProcessRounds() {
        try {
            const rounds = await this.getAllRounds();

            // Process each round based on its state
            console.log("rounds", rounds);
            for (const round of rounds) {
                console.log(`🔍 Round ${round.roundNumber}: Active=${round.isActive}, Finalized=${round.isFinalized}, Tickets=${round.ticketsSold}/${round.maxTickets}`);

                if (round.isActive && this.isRoundFull(round)) {
                    await this.processFullRound(round);
                } else if (!round.isActive && !round.isFinalized) {
                    await this.tryFinalizeRound(round);
                }
            }

            // Check if we need to start a new round
            const hasActiveRound = rounds.some(round => round.isActive);

            if (!hasActiveRound) {
                console.log("📝 No active rounds found, starting new round...");
                await this.startNewRound();
            }

        } catch (error) {
            console.error("❌ Error in monitoring cycle:", error.message);
        }
    }

    public async start() {
        console.log("🤖 Jackpot Bot starting...");
        console.log("📡 Cluster:", CLUSTER);
        console.log("🌐 RPC URL:", RPC_URL);
        console.log("⏱️  Monitor interval:", MONITOR_INTERVAL / 1000, "seconds");
        console.log("⏰ Delay between actions:", DELAY_BETWEEN_ACTIONS / 1000, "seconds");

        this.isRunning = true;

        process.on('SIGINT', () => {
            console.log("\n🛑 Shutting down bot...");
            this.isRunning = false;
        });

        let cycleCount = 0;
        while (this.isRunning) {
            cycleCount++;
            console.log(`\n🔄 Monitoring cycle ${cycleCount}...`);

            await this.checkAndProcessRounds();

            if (this.isRunning) {
                console.log(`⏱️  Waiting ${MONITOR_INTERVAL / 1000}s before next check...`);
                await this.sleep(MONITOR_INTERVAL);
            }
        }

        console.log("👋 Bot stopped.");
    }
}

// Main execution
async function main() {
    const bot = new JackpotBot();
    await bot.start();
}

main().catch(console.error); 