// import * as anchor from "@coral-xyz/anchor";
// import { Program, AnchorError } from "@coral-xyz/anchor";
// import { PublicKey, Keypair, Connection, LAMPORTS_PER_SOL } from "@solana/web3.js";
// import { Jackpot } from "../target/types/jackpot";
// import { JackpotPDAs, JackpotInstructions, JackpotHelpers, sendTransaction } from "./utils/jackpot-utils";
// import { expect } from "chai";

// describe("Jackpot Program", () => {
//   // Configure the client to use the local cluster
//   anchor.setProvider(anchor.AnchorProvider.env());
//   const program = anchor.workspace.Jackpot as Program<Jackpot>;
//   const connection = program.provider.connection;

//   // Test accounts
//   let admin: Keypair;
//   let user1: Keypair;
//   let user2: Keypair;
//   let user3: Keypair;
//   let user4: Keypair;
//   let user5: Keypair;

//   // Program configuration
//   const ticketPrice = new anchor.BN(LAMPORTS_PER_SOL * 0.1); // 0.1 SOL
//   const ticketsPerRound = new anchor.BN(5);
//   const roundDuration = new anchor.BN(3600); // 1 hour in seconds

//   before(async () => {
//     // Generate test accounts
//     admin = Keypair.generate();
//     user1 = Keypair.generate();
//     user2 = Keypair.generate();
//     user3 = Keypair.generate();
//     user4 = Keypair.generate();
//     user5 = Keypair.generate();

//     // Airdrop SOL to test accounts
//     await JackpotHelpers.airdropToAccounts(
//       connection,
//       [admin.publicKey, user1.publicKey, user2.publicKey, user3.publicKey, user4.publicKey, user5.publicKey],
//       5 * LAMPORTS_PER_SOL
//     );
//   });

//   describe("Config Management", () => {
//     it("should initialize jackpot config successfully", async () => {
//       const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
//       console.log("configPDA", configPDA.toString());
//       const instruction = await JackpotInstructions.initializeConfig(
//         program,
//         admin,
//         ticketPrice,
//         ticketsPerRound,
//         roundDuration
//       );
//       const tx = await sendTransaction(connection, [instruction], [admin]);
//       console.log("tx", tx.toString());

//       const configAccount = await program.account.config.fetch(configPDA);
//       expect(configAccount.admin.toString()).to.equal(admin.publicKey.toString());
//       expect(configAccount.ticketPrice.toString()).to.equal(ticketPrice.toString());
//       expect(configAccount.ticketsPerRound.toString()).to.equal(ticketsPerRound.toString());
//       expect(configAccount.roundDuration.toString()).to.equal(roundDuration.toString());
//     });

//     it("should start a new round successfully", async () => {
//       const instruction = await JackpotInstructions.startRound(
//         program,
//         admin
//       );
//       const tx = await sendTransaction(connection, [instruction], [admin]);
//       console.log("Start round tx:", tx.toString());

//       // Verify round was created
//       const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
//       const configAccount = await program.account.config.fetch(configPDA);
//       const [roundPDA] = JackpotPDAs.deriveRoundPDA(program, configAccount.currentRound.toNumber());
//       const roundAccount = await program.account.round.fetch(roundPDA);

//       expect(roundAccount.isActive).to.be.true;
//       expect(roundAccount.ticketsSold.toNumber()).to.equal(0);
//     });

//     it("should buy tickets successfully", async () => {
//       const users = [user1, user2, user3, user4, user5];
//       const tickets = [Keypair.generate(), Keypair.generate(), Keypair.generate(), Keypair.generate(), Keypair.generate()];

//       // Buy all 5 tickets to meet the round requirement
//       for (let i = 0; i < 5; i++) {
//         const instruction = await JackpotInstructions.buyTicket(
//           program,
//           users[i],
//           tickets[i]
//         );
//         const tx = await sendTransaction(connection, [instruction], [users[i], tickets[i]], { skipPreflight: true });
//         console.log(`Buy ticket ${i + 1} tx:`, tx.toString());
//       }

//       // Verify all tickets were sold
//       const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
//       const configAccount = await program.account.config.fetch(configPDA);
//       const [roundPDA] = JackpotPDAs.deriveRoundPDA(program, configAccount.currentRound.toNumber());
//       const roundAccount = await program.account.round.fetch(roundPDA);

//       expect(roundAccount.ticketsSold.toNumber()).to.equal(5);
//     });

//     it("should end the round successfully", async () => {
//       const instruction = await JackpotInstructions.endRound(
//         program,
//         admin
//       );
//       const tx = await sendTransaction(connection, [instruction], [admin]);
//       console.log("End round tx:", tx.toString());

//       // Verify round was finalized
//       const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
//       const configAccount = await program.account.config.fetch(configPDA);
//       const [roundPDA] = JackpotPDAs.deriveRoundPDA(program, configAccount.currentRound.toNumber());
//       const roundAccount = await program.account.round.fetch(roundPDA);
//       console.log("roundAccount", roundAccount);
//       expect(roundAccount.isActive).to.be.false;
//       expect(roundAccount.isFinalized).to.be.true;
//     });

//     it("should claim winnings successfully", async () => {
//       const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
//       const configAccount = await program.account.config.fetch(configPDA);
//       const roundNumber = configAccount.currentRound.toNumber();

//       const users = [user1, user2, user3, user4, user5];
//       for (let ticketNumber = 1; ticketNumber <= 5; ticketNumber++) {

//         const instruction = await JackpotInstructions.claimWinnings(
//           program,
//           users[ticketNumber - 1],
//         );
//         console.log("instruction", instruction);
//         const tx = await sendTransaction(connection, [instruction], [users[ticketNumber - 1]], { skipPreflight: true });
//         console.log(`Claim winnings for ticket ${ticketNumber} tx:`, tx.toString());


//       }


//     });
//   });
// });
