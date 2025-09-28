import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, Keypair, Connection, LAMPORTS_PER_SOL, SystemProgram, TransactionInstruction, Signer, Transaction, ConfirmOptions, TransactionSignature } from "@solana/web3.js";
import { Jackpot } from "./idl/jackpot";
import { config } from "chai";
import { 
  Orao, 
  networkStateAccountAddress, 
  randomnessAccountAddress 
} from "@orao-network/solana-vrf";

export class JackpotPDAs {

  static deriveConfigPDA(program: Program<Jackpot>): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      program.programId
    );
  }

  /**
   * Derives the Round PDA for a specific round number
   * Seeds: ["round", round_number_as_le_bytes]
   */
  static deriveRoundPDA(program: Program<Jackpot>, roundNumber: number): [PublicKey, number] {
    const roundNumberBuffer = Buffer.alloc(8);
    roundNumberBuffer.writeBigUInt64LE(BigInt(roundNumber), 0);
    console.log("roundNumberBuffer", roundNumberBuffer);
    return PublicKey.findProgramAddressSync(
      [Buffer.from("round"), roundNumberBuffer],
      program.programId
    );
  }

  static deriveTreasuryPDA(program: Program<Jackpot>): [PublicKey, number] {
    const [configPDA] = JackpotPDAs.deriveConfigPDA(program);

    const [treasuryPDA] = PublicKey.findProgramAddressSync(
      [Buffer.from("treasury"), configPDA.toBuffer()],
      program.programId
    );

    return [treasuryPDA, 0];
  }


  static generateVrfSeed(roundNumber: number): Buffer {
    return Keypair.generate().publicKey.toBuffer();
  }

  /**
   * Get VRF randomness account address for a given seed
   */
  static getVrfRandomnessAccount(seed: Buffer): PublicKey {
    return randomnessAccountAddress(seed);
  }
}

export class JackpotInstructions {
  static async initializeConfig(
    program: Program<Jackpot>,
    admin: Keypair,
    bot: PublicKey,
    ticketPrice: anchor.BN,
    maxTicketsPerRound: anchor.BN,
    roundDuration: anchor.BN
  ) {
    console.log("admin", admin.publicKey.toString());

    const instruction = program.methods
      .initializeConfig(
        ticketPrice,
        maxTicketsPerRound,
        roundDuration,
        admin.publicKey,
        bot
      )
      .accounts({
        admin: admin.publicKey,
      }).instruction(); 

      return instruction;
  }

  /**
   * Start a new round
   */
  static async startRound(
    program: Program<Jackpot>,
    admin: Keypair,
    isNewRound: boolean = false
  ) {
    const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    const configAccount = await program.account.config.fetch(configPDA);
    const roundNumber = configAccount.currentRound.toNumber();
    const [roundPDA] = JackpotPDAs.deriveRoundPDA(program, isNewRound ? roundNumber + 1 : roundNumber);
    console.log("roundNumber", roundNumber);
    const instruction = program.methods
      .startRound()
      .accounts({
        round: roundPDA,
        admin: admin.publicKey,
      })
      .signers([admin])
      .instruction();

    return instruction;
  }

  static async buyTicket(
    program: Program<Jackpot>,
    buyer: Keypair,
    ticket: Keypair
  ) {
    const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    const configAccount = await program.account.config.fetch(configPDA);
    const [roundPDA] = JackpotPDAs.deriveRoundPDA(program, configAccount.currentRound.toNumber());
    const [treasuryPDA] = JackpotPDAs.deriveTreasuryPDA(program);

    const instruction = program.methods
      .buyTicket()
      .accounts({
        ticket: ticket.publicKey,
        buyer: buyer.publicKey,
      })
      .signers([buyer, ticket])
      .instruction();

    return instruction;
  }

  /**
   * End the current round with VRF request
   */
  static async endRound(
    program: Program<Jackpot>,
    admin: Keypair,
    vrfTreasury: PublicKey
  ) {
    const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    const configAccount = await program.account.config.fetch(configPDA);
    const roundNumber = configAccount.currentRound.toNumber();

    // Generate VRF seed for this round
    const vrfSeed = JackpotPDAs.generateVrfSeed(roundNumber);
    const vrfRequest = JackpotPDAs.getVrfRandomnessAccount(vrfSeed);

    const instruction = program.methods
      .endRound(Array.from(vrfSeed))
      .accounts({
        admin: admin.publicKey,
        // @ts-ignore
        vrfRequest: vrfRequest,
        vrfTreasury: vrfTreasury,
        // @ts-ignore
        vrfConfig: networkStateAccountAddress(),
        // @ts-ignore
        vrfProgram: new PublicKey("VRFzZoJdhFWL8rkvu87LpKM3RbcVezpMEc6X5GVDr7y"),
      })
      .signers([admin])
      .instruction();

    return instruction;
  }


  /**
   * Finalize round after VRF fulfillment
   */
  static async finalizeRound(
    program: Program<Jackpot>,
    admin: Keypair,
    roundNumber: number,
  ) {
    const round = await program.account.round.fetch(JackpotPDAs.deriveRoundPDA(program, roundNumber)[0]);
    const vrfSeed = round.vrfSeed;
    const vrfRandomness = JackpotPDAs.getVrfRandomnessAccount(Buffer.from(vrfSeed));
    console.log("vrfRandomness", vrfRandomness.toString());
    const instruction = program.methods
      .finalizeRound()
      .accounts({
        admin: admin.publicKey,
        vrfRandomness: vrfRandomness,
      })
      .signers([admin])
      .instruction();

    return instruction;
  }

  /**
   * Claim winnings with VRF verification
   */
  static async claimWinnings(
    program: Program<Jackpot>,
    sender: Keypair,
    winner: Keypair,
    roundNumber: number
  ) {
    const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    const [roundPDA] = JackpotPDAs.deriveRoundPDA(program, roundNumber);
    

    // Find the ticket for this winner in this round
    const ticketAccounts = await program.account.ticket.all();
    const ticket = ticketAccounts.find(t => 
      t.account.owner.equals(winner.publicKey) && 
      t.account.roundNumber.toNumber() === roundNumber
    );
    
    if (!ticket) {
      throw new Error(`No ticket found for winner ${winner.publicKey.toString()} in round ${roundNumber}`);
    }
    
    const instruction = program.methods
      .claimWinnings()
      .accounts({
        ticket: ticket.publicKey,
        winner: winner.publicKey,
        sender: winner.publicKey,
        // @ts-ignore
        round: roundPDA,
      })
      .instruction();

    return instruction;
  }

  /**
   * Update program configuration
   */
  static async updateConfigInstruction(
    program: Program<Jackpot>,
    admin: Keypair,
    ticketPrice?: anchor.BN,
    maxTicketsPerRound?: anchor.BN,
    roundDuration?: anchor.BN,
    newAdmin?: PublicKey
  ) {
    const instruction = program.methods
      .updateConfig(
        ticketPrice || null,
        maxTicketsPerRound || null,
        roundDuration || null,
        newAdmin || null
      )
      .accounts({
        admin: admin.publicKey,
      })
      .signers([admin])
      .instruction();

    return instruction;
  }

  /**
   * Withdraw funds from treasury
   */
  static async withdrawTreasury(
    program: Program<Jackpot>,
    admin: Keypair,
    amount: anchor.BN
  ) {
    const [configPDA] = JackpotPDAs.deriveConfigPDA(program);
    const [treasuryPDA] = JackpotPDAs.deriveTreasuryPDA(program);

    const instruction = program.methods
      .withdrawTreasury(amount)
      .accounts({
        admin: admin.publicKey,
      })
      .signers([admin])
      .instruction();

    return instruction;
  }
}

/**
 * Helper functions for testing
 */
export class JackpotHelpers {
  /**
   * Generate valid lottery numbers (6 unique numbers between 1-50)
   */
  static generateValidNumbers(): number[] {
    const numbers: number[] = [];
    while (numbers.length < 6) {
      const num = Math.floor(Math.random() * 50) + 1;
      if (!numbers.includes(num)) {
        numbers.push(num);
      }
    }
    return numbers.sort((a, b) => a - b);
  }

  /**
   * Generate multiple sets of valid lottery numbers
   */
  static generateMultipleValidNumbers(count: number): number[][] {
    const allNumbers: number[][] = [];
    for (let i = 0; i < count; i++) {
      allNumbers.push(this.generateValidNumbers());
    }
    return allNumbers;
  }

  /**
   * Wait for a specified amount of time
   */
  static async sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Airdrop SOL to multiple accounts with retry logic
   */
  static async airdropToAccounts(
    connection: Connection,
    accounts: PublicKey[],
    amount: number = 2 * LAMPORTS_PER_SOL
  ): Promise<void> {
    const maxRetries = 3;
    const retryDelay = 1000; // 1 second
    
    for (const account of accounts) {
      let retries = 0;
      while (retries < maxRetries) {
        try {
          console.log(`Airdropping ${amount / LAMPORTS_PER_SOL} SOL to ${account.toString()}`);
          const signature = await connection.requestAirdrop(account, amount);
          await connection.confirmTransaction(signature, 'confirmed');
          console.log(`Successfully airdropped to ${account.toString()}`);
          break; // Success, move to next account
        } catch (error) {
          retries++;
          console.log(`Airdrop attempt ${retries} failed for ${account.toString()}: ${error.message}`);
          
          if (retries >= maxRetries) {
            console.log(`Max retries reached for ${account.toString()}, skipping...`);
            // Don't throw error, just continue with next account
            break;
          }
          
          // Wait before retrying
          if (retries < maxRetries) {
            await JackpotHelpers.sleep(retryDelay);
          }
        }
        }
      }
    }
    
  /**
   * Get account balance in SOL
   */
  static async getBalance(connection: Connection, account: PublicKey): Promise<number> {
    const balance = await connection.getBalance(account);
    return balance / LAMPORTS_PER_SOL;
  }

  /**
   * Log account balances for debugging
   */
  static async logBalances(connection: Connection, accounts: { name: string, publicKey: PublicKey }[]): Promise<void> {
    console.log("\n=== Account Balances ===");
    for (const account of accounts) {
      const balance = await this.getBalance(connection, account.publicKey);
      console.log(`${account.name}: ${balance} SOL`);
    }
    console.log("========================\n");
  }
}

export async function sendTransaction(
  connection: Connection,
  ixs: TransactionInstruction[],
  signers: Array<Signer>,
  options?: ConfirmOptions
): Promise<TransactionSignature> {
  const tx = new Transaction();
  tx.add(...ixs);
  
  const signature = await connection.sendTransaction(tx, signers, options);
  await connection.confirmTransaction(signature, 'confirmed');
  
  return signature;
}



