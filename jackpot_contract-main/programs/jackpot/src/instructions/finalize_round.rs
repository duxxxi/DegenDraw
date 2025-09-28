use anchor_lang::prelude::*;
use crate::state::*;
use crate::errors::*;
use orao_solana_vrf::state::RandomnessAccountData;
use orao_solana_vrf::RANDOMNESS_ACCOUNT_SEED;
use anchor_lang::solana_program::keccak;

#[derive(Accounts)]
pub struct FinalizeRound<'info> {
    #[account(
        mut,
        seeds = [Config::SEED_PREFIX],
        bump = config.bump
    )]
    pub config: Account<'info, Config>,
    
    #[account(
        mut,
        seeds = [Round::SEED_PREFIX, &config.current_round.to_le_bytes()],
        bump = round.bump,
        constraint = !round.is_active @ JackpotError::RoundAlreadyActive,
        constraint = !round.is_finalized @ JackpotError::RoundAlreadyFinalized
    )]
    pub round: Account<'info, Round>,
    
    /// VRF randomness account that should be fulfilled
    /// CHECK: This account is validated by checking its data
    #[account(
        seeds = [RANDOMNESS_ACCOUNT_SEED, &round.vrf_seed],
        bump,
        seeds::program = orao_solana_vrf::ID
    )]
    pub vrf_randomness: AccountInfo<'info>,
    
    #[account(
        mut,
        constraint = admin.key() == config.bot || admin.key() == config.admin @ JackpotError::Unauthorized
    )]
    pub admin: Signer<'info>,
}

pub fn finalize_round_handler(ctx: Context<FinalizeRound>) -> Result<()> {
    let round = &mut ctx.accounts.round;
    
    // Check if any tickets were sold
    require!(round.tickets_sold > 0, JackpotError::NoTicketsSold);
    
    // Deserialize the VRF randomness account
    let randomness_data = RandomnessAccountData::try_deserialize(
        &mut ctx.accounts.vrf_randomness.data.borrow().as_ref()
    ).map_err(|_| JackpotError::InvalidRandomnessAccount)?;
    
    // Check if randomness is fulfilled
    let randomness = randomness_data.fulfilled_randomness()
        .ok_or(JackpotError::RandomnessNotFulfilled)?;
    msg!("randomness: {:?}", randomness);
    msg!("round.tickets_sold: {}", round.tickets_sold);
    
    let clock = Clock::get()?;
    
    let winning_ticket_number = get_winning_ticket_number(randomness, round.tickets_sold);
    msg!("winning_ticket_number: {}", winning_ticket_number);
    round.winning_ticket_number = winning_ticket_number;
    round.is_finalized = true;
    ctx.accounts.config.current_round += 1;

    msg!("Round #{} finalized with randomness from VRF", round.round_number);

    emit!(RoundFinalizedEvent {
        round_number: round.round_number,
        randomness: *randomness,
        finalized_time: clock.unix_timestamp,
    });
    
    Ok(())
}


fn get_winning_ticket_number(randomness: &[u8; 64], tickets_sold: u64) -> u64 {    
    if tickets_sold == 0 {
        return 0;
    }
    
    let hash = keccak::hash(randomness);
    
    let mut bytes = [0u8; 8];
    bytes.copy_from_slice(&hash.to_bytes()[0..8]);
    
    let random_u64 = u64::from_le_bytes(bytes);
    msg!("random_u64: {}", random_u64);
    
    random_u64.checked_rem(tickets_sold).unwrap_or(0) + 1
}

#[event]
pub struct RoundFinalizedEvent {
    pub round_number: u64,
    pub randomness: [u8; 64],
    pub finalized_time: i64,
} 