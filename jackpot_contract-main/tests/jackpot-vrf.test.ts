import assert from "assert";
import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import {
    Keypair,
    PublicKey,
    SystemProgram,
    LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import {
    Orao,
    networkStateAccountAddress,
    randomnessAccountAddress,
    FulfillBuilder,
    InitBuilder,
} from "@orao-network/solana-vrf";
import { Jackpot } from "../target/types/jackpot";
import { JackpotPDAs, JackpotInstructions, JackpotHelpers, sendTransaction } from "./utils/jackpot-utils";
import { expect } from "chai";
import nacl from "tweetnacl";

describe("Jackpot with Orao VRF", () => {
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);

    const program = anchor.workspace.Jackpot as Program<Jackpot>;
    const vrf = new Orao(provider);
    const connection = program.provider.connection;

    // Test VRF accounts - use consistent treasury
    let treasury: Keypair;
    const fulfillmentAuthorityPath = "./fulfillment.json";
    const fulfillmentAuthorityData = JSON.parse(require('fs').readFileSync(fulfillmentAuthorityPath, "utf8"));
    const fulfillmentAuthority = Keypair.fromSecretKey(new Uint8Array(fulfillmentAuthorityData));
    console.log("🔑 Fulfillment authority public key:", fulfillmentAuthority.publicKey.toString());
    const admin = provider.wallet.payer as Keypair;

    let user1: Keypair;
    let user2: Keypair;
    let user3: Keypair;
    let user4: Keypair;
    let user5: Keypair;

    // Program configuration
    const ticketPrice = new anchor.BN(LAMPORTS_PER_SOL * 0.1); // 0.1 SOL
    const ticketsPerRound = new anchor.BN(5);
    const roundDuration = new anchor.BN(3600); // 1 hour in seconds

    // Helper function to generate VRF seed
    function generateVrfSeed(roundNumber: number): Buffer {
        const seed = Buffer.alloc(32);
        const roundBytes = Buffer.alloc(8);
        roundBytes.writeBigUInt64LE(BigInt(roundNumber), 0);
        seed.set(roundBytes, 0);
        
        // Add additional entropy
        for (let i = 8; i < 32; i++) {
            seed[i] = (roundNumber * 31 + i) & 0xff;
        }
        
        return seed;
    }

    // Helper function to fulfill VRF randomness
    async function emulateFulfill(seed: Buffer) {

        let signature = nacl.sign.detached(
            seed,
            fulfillmentAuthority.secretKey
        );
        await new FulfillBuilder(vrf, seed).rpc(
            fulfillmentAuthority.publicKey,
            signature
        );
    }

    before(async () => {

        const treasuryPath =  "./vrf-treasury.json";
        
 
        const treasuryData = JSON.parse(require('fs').readFileSync(treasuryPath, "utf8"));
        treasury = Keypair.fromSecretKey(new Uint8Array(treasuryData));


        user1 = Keypair.generate();
        user2 = Keypair.generate();
        user3 = Keypair.generate();
        user4 = Keypair.generate();
        user5 = Keypair.generate();

        // Airdrop SOL to test accounts
        await JackpotHelpers.airdropToAccounts(
            connection,
            [user1.publicKey, user2.publicKey, user3.publicKey, user4.publicKey, user5.publicKey]
        );
        
        // Initialize test VRF
        const fee = 1 * LAMPORTS_PER_SOL;
        const fulfillmentAuthorities = [fulfillmentAuthority.publicKey];
        const configAuthority = Keypair.generate();

        await new InitBuilder(
            vrf,
            configAuthority.publicKey,
            treasury.publicKey,
            fulfillmentAuthorities,
            new BN(fee)
        ).rpc();
    });

    // it("should initialize jackpot config", async () => {
    //     const instruction = await JackpotInstructions.initializeConfig(
    //         program,
    //         admin,
    //         ticketPrice,
    //         ticketsPerRound,
    //         roundDuration
    //     );
        
    //     const tx = await sendTransaction(connection, [instruction], [admin]);
    //     console.log("Initialize config tx:", tx);

    //     const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    //     const configAccount = await program.account.config.fetch(configPDA);
    //     expect(configAccount.admin.toString()).to.equal(admin.publicKey.toString());
    //     expect(configAccount.ticketPrice.toString()).to.equal(ticketPrice.toString());
    //     expect(configAccount.ticketsPerRound.toString()).to.equal(ticketsPerRound.toString());
    // });

    // it("should start a new round", async () => {
    //     const instruction = await JackpotInstructions.startRound(program, admin);
    //     const tx = await sendTransaction(connection, [instruction], [admin]);
    //     console.log("Start round tx:", tx);

    //     const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    //     const configAccount = await program.account.config.fetch(configPDA);
    //     const [roundPDA] = JackpotPDAs.deriveRoundPDA(program, configAccount.currentRound.toNumber());
    //     const roundAccount = await program.account.round.fetch(roundPDA);
        
    //     expect(roundAccount.isActive).to.be.true;
    //     expect(roundAccount.ticketsSold.toNumber()).to.equal(0);
    // });

    // it("should buy tickets for all users", async () => {
    //     const users = [user1, user2, user3, user4, user5];
    //     const tickets = [Keypair.generate(), Keypair.generate(), Keypair.generate(), Keypair.generate(), Keypair.generate()];

    //     // Buy all 5 tickets
    //     for (let i = 0; i < 5; i++) {
    //         const instruction = await JackpotInstructions.buyTicket(program, users[i], tickets[i]);
    //         const tx = await sendTransaction(connection, [instruction], [users[i], tickets[i]]);
    //         console.log(`Buy ticket ${i + 1} tx:`, tx);
    //     }

    //     // Verify all tickets were sold
    //     const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    //     const configAccount = await program.account.config.fetch(configPDA);
    //     const [roundPDA] = JackpotPDAs.deriveRoundPDA(program, configAccount.currentRound.toNumber());
    //     const roundAccount = await program.account.round.fetch(roundPDA);
        
    //     expect(roundAccount.ticketsSold.toNumber()).to.equal(5);
    // });

    // it("should end round and request VRF randomness", async () => {
    //     const instruction = await JackpotInstructions.endRound(program, admin, treasury.publicKey);
    //     const tx = await sendTransaction(connection, [instruction], [admin], {skipPreflight: true});
    //     console.log("End round tx:", tx);

    //     // Verify round is no longer active
    //     const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    //     const configAccount = await program.account.config.fetch(configPDA);
    //     const [roundPDA] = JackpotPDAs.deriveRoundPDA(program, configAccount.currentRound.toNumber());
    //     const roundAccount = await program.account.round.fetch(roundPDA);
        
    //     expect(roundAccount.isActive).to.be.false;
    //     expect(roundAccount.isFinalized).to.be.false; // Not finalized until VRF fulfillment
    // });

    // it("should fulfill VRF and finalize round", async () => {
    //     const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    //     const configAccount = await program.account.config.fetch(configPDA);
    //     const roundNumber = configAccount.currentRound.toNumber();
    //     const vrfSeed = generateVrfSeed(roundNumber);

    //     // Fulfill the VRF request
    //     await emulateFulfill(vrfSeed);

    //     // Wait for fulfillment and verify randomness
    //     const randomnessData = await vrf.waitFulfilled(vrfSeed);
    //     assert.ok(!Buffer.from(randomnessData.randomness).equals(Buffer.alloc(64)));

    //     // Finalize the round
    //     const instruction = await JackpotInstructions.finalizeRound(program, admin, roundNumber);
    //     const tx = await sendTransaction(connection, [instruction], [admin]);
    //     console.log("Finalize round tx:", tx);

    //     // Verify round is finalized
    //     const [roundPDA] = JackpotPDAs.deriveRoundPDA(program, roundNumber);
    //     const roundAccount = await program.account.round.fetch(roundPDA);
    //     expect(roundAccount.isFinalized).to.be.true;
    // });

    // it("should allow winners to claim prizes", async () => {
    //     const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    //     const configAccount = await program.account.config.fetch(configPDA);
    //     const roundNumber = configAccount.currentRound.toNumber();

    //     const users = [user1, user2, user3, user4, user5];
    //     let winnersFound = 0;

    //     for (let i = 0; i < users.length; i++) {
    //         try {
    //             const instruction = await JackpotInstructions.claimWinnings(program, users[i], users[i], roundNumber - 1);
    //             const tx = await sendTransaction(connection, [instruction], [users[i]], {skipPreflight: true});
    //             console.log(`User ${i + 1} won and claimed prize! Tx:`, tx);
    //             winnersFound++;
    //         } catch (error) {
    //             console.log(`User ${i + 1} did not win or already claimed:`, error.message);
    //         }
    //     }

    //     console.log(`Total winners found: ${winnersFound}`);
    //     expect(winnersFound).to.be.greaterThan(0);
    // });

    // it("should start a new round after previous one is finalized", async () => {
    //     const instruction = await JackpotInstructions.startRound(program, admin);
    //     const tx = await sendTransaction(connection, [instruction], [admin]);
    //     console.log("Start new round tx:", tx);

    //     const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    //     const configAccountAfter = await program.account.config.fetch(configPDA);
    //     const [nextRoundPDA] = JackpotPDAs.deriveRoundPDA(program, configAccountAfter.currentRound.toNumber());

    //     const newRoundAccount = await program.account.round.fetch(nextRoundPDA);
    //     expect(newRoundAccount.isActive).to.be.true;
    //     expect(newRoundAccount.ticketsSold.toNumber()).to.equal(0);
    // });


    // it("should start a new round after previous one is finalized", async () => {
    //     const instruction = await JackpotInstructions.startRound(program, admin);
    //     const tx = await sendTransaction(connection, [instruction], [admin]);
    //     console.log("Start new round tx:", tx);

    //     const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    //     const configAccountAfter = await program.account.config.fetch(configPDA);
    //     const [nextRoundPDA] = JackpotPDAs.deriveRoundPDA(program, configAccountAfter.currentRound.toNumber());

    //     const newRoundAccount = await program.account.round.fetch(nextRoundPDA);
    //     expect(newRoundAccount.isActive).to.be.true;
    //     expect(newRoundAccount.ticketsSold.toNumber()).to.equal(0);
    // });

    it("should run 100 rounds and show winning ticket numbers", async () => {
        console.log("\n🎰 Starting 100 rounds test to analyze winning patterns...\n");

        // Initialize jackpot config first (since other tests are commented out)
        try {
            const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
            await program.account.config.fetch(configPDA);
            console.log("✅ Config already exists");
        } catch (error) {
            console.log("🔧 Initializing jackpot config...");
            const initInstruction = await JackpotInstructions.initializeConfig(
                program,
                admin,
                ticketPrice,
                ticketsPerRound,
                roundDuration
            );
            await sendTransaction(connection, [initInstruction], [admin]);
            console.log("✅ Config initialized");
        }

        const winningNumbers: number[] = [];
        const users = [user1, user2, user3, user4, user5];

        for (let roundIndex = 0; roundIndex < 100; roundIndex++) {
            console.log(`\n--- Round ${roundIndex + 1}/100 ---`);

            try {
                // Start new round
                const startInstruction = await JackpotInstructions.startRound(program, admin);
                await sendTransaction(connection, [startInstruction], [admin]);

                // Buy 5 tickets
                const tickets = [Keypair.generate(), Keypair.generate(), Keypair.generate(), Keypair.generate(), Keypair.generate()];
                for (let i = 0; i < 5; i++) {
                    const buyInstruction = await JackpotInstructions.buyTicket(program, users[i], tickets[i]);
                    await sendTransaction(connection, [buyInstruction], [users[i], tickets[i]]);
                }

                // Get current round number
                const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
                const configAccount = await program.account.config.fetch(configPDA);
                const currentRoundNumber = configAccount.currentRound.toNumber();

                // End round and request VRF
                const endInstruction = await JackpotInstructions.endRound(program, admin, treasury.publicKey);
                await sendTransaction(connection, [endInstruction], [admin], { skipPreflight: true });

                // Fulfill VRF
                const vrfSeed = generateVrfSeed(currentRoundNumber);
                await emulateFulfill(vrfSeed);

                // Wait a bit for VRF fulfillment
                await new Promise(resolve => setTimeout(resolve, 100));

                // Finalize round
                const finalizeInstruction = await JackpotInstructions.finalizeRound(program, admin, currentRoundNumber);
                await sendTransaction(connection, [finalizeInstruction], [admin]);

                // Get winning ticket number
                const [roundPDA] = JackpotPDAs.deriveRoundPDA(program, currentRoundNumber);
                const roundAccount = await program.account.round.fetch(roundPDA);
                const winningTicketNumber = roundAccount.winningTicketNumber.toNumber();

                winningNumbers.push(winningTicketNumber);
                console.log(`Round ${currentRoundNumber}: Winning ticket = ${winningTicketNumber}`);

            } catch (error) {
                console.error(`Error in round ${roundIndex + 1}:`, error.message);
                break;
            }
        }

        // Analyze results
        console.log("\n📊 ANALYSIS OF 100 ROUNDS:");
        console.log("Winning ticket numbers:", winningNumbers);

        // Count frequency of each winning number (1-5)
        const frequency: Record<number, number> = {};
        winningNumbers.forEach(num => {
            frequency[num] = (frequency[num] || 0) + 1;
        });

        console.log("\n🎯 Frequency analysis:");
        for (let i = 1; i <= 5; i++) {
            const count = frequency[i] || 0;
            const percentage = ((count / winningNumbers.length) * 100).toFixed(1);
            console.log(`Ticket ${i}: ${count} wins (${percentage}%)`);
        }

        // Check for patterns
        console.log("\n🔍 Pattern analysis:");
        const uniqueNumbers = new Set(winningNumbers);
        console.log(`Unique winning numbers: ${uniqueNumbers.size} out of 5 possible`);
        console.log(`Total rounds completed: ${winningNumbers.length}`);

        // Show first 20 results for pattern checking
        console.log("\n📋 First 20 results:");
        console.log(winningNumbers.slice(0, 20).join(", "));

        // Check if results are deterministic by comparing same round numbers
        const sameRoundResults: Record<number, number[]> = {};
        winningNumbers.forEach((winningNum, index) => {
            const roundNum = index + 3; // Starting from round 3 since we had 2 rounds before
            if (!sameRoundResults[roundNum]) {
                sameRoundResults[roundNum] = [];
            }
            sameRoundResults[roundNum].push(winningNum);
        });

        console.log("\n🔬 Deterministic check (same VRF seed should give same result):");
        console.log("If deterministic, all round numbers with same seed should have same winning ticket");

        expect(winningNumbers.length).to.be.greaterThan(50); // Ensure we completed at least 50 rounds
    }).timeout(300000); // 5 minute timeout for 100 rounds
});
