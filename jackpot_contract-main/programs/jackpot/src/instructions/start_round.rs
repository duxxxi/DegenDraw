use anchor_lang::prelude::*;
use crate::state::*;
use crate::errors::*;

#[derive(Accounts)]
pub struct StartRound<'info> {
    #[account(
        mut,
        seeds = [Config::SEED_PREFIX],
        bump = config.bump
    )]
    pub config: Account<'info, Config>,
    
    #[account(
        init,
        payer = admin,
        space = Round::LEN,
        seeds = [Round::SEED_PREFIX, &(config.current_round + 0).to_le_bytes()],
        bump
    )]
    pub round: Account<'info, Round>,
    
    #[account(
        mut,
        constraint = admin.key() == config.bot || admin.key() == config.admin @ JackpotError::Unauthorized
    )]
    pub admin: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

pub fn start_round_handler(ctx: Context<StartRound>) -> Result<()> {
    let config = &mut ctx.accounts.config;
    let round = &mut ctx.accounts.round;
    let clock = Clock::get()?;
    
    
    
    round.round_number = config.current_round;
    round.start_time = clock.unix_timestamp;
    round.ticket_price = config.ticket_price;
    round.tickets_sold = 0;
    round.is_active = true;
    round.is_finalized = false;
    round.vrf_seed = [0u8; 32];  // Initialize VRF seed as empty

    round.bump = ctx.bumps.round;

    
    msg!("Started new round #{}", round.round_number);
    
    Ok(())
} 