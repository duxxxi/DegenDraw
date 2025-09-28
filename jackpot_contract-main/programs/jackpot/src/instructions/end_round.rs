use anchor_lang::prelude::*;
use crate::state::*;
use crate::errors::*;
use orao_solana_vrf::program::OraoVrf;
use orao_solana_vrf::state::NetworkState;
use orao_solana_vrf::cpi::accounts::RequestV2;
use orao_solana_vrf::{CONFIG_ACCOUNT_SEED, RANDOMNESS_ACCOUNT_SEED};
use std::str::FromStr;

#[derive(Accounts)]
#[instruction(vrf_seed: [u8; 32])]
pub struct EndRound<'info> {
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
        constraint = round.is_active @ JackpotError::RoundNotActive,
        constraint = !round.is_finalized @ JackpotError::RoundAlreadyFinalized
    )]
    pub round: Account<'info, Round>,
    
    #[account(
        mut,
        constraint = admin.key() == config.bot || admin.key() == config.admin @ JackpotError::Unauthorized
    )]
    pub admin: Signer<'info>,

    /// VRF randomness request account
    /// CHECK: This account will be created by the VRF program
    #[account(
        mut,
        seeds = [RANDOMNESS_ACCOUNT_SEED, &vrf_seed],
        bump,
        seeds::program = orao_solana_vrf::ID
    )]
    pub vrf_request: AccountInfo<'info>,

    /// VRF treasury account
    /// CHECK: This is validated by the VRF program
    #[account(mut)]
    pub vrf_treasury: AccountInfo<'info>,

    /// VRF network state account
    #[account(
        mut,
        seeds = [CONFIG_ACCOUNT_SEED],
        bump,
        seeds::program = orao_solana_vrf::ID
    )]
    pub vrf_config: Account<'info, NetworkState>,

    /// VRF program
    pub vrf_program: Program<'info, OraoVrf>,
    
    pub system_program: Program<'info, System>,
}

pub fn end_round_handler(ctx: Context<EndRound>, vrf_seed: [u8; 32]) -> Result<()> {
    if vrf_seed == [0_u8; 32] {
        return Err(JackpotError::WrongRound.into());
        }
    let round = &mut ctx.accounts.round;
    if round.tickets_sold < ctx.accounts.config.tickets_per_round {
        return Err(JackpotError::NotEnoughTicketsSold.into());
    }

    let clock = Clock::get()?;
        
    let cpi_program = ctx.accounts.vrf_program.to_account_info();
    let cpi_accounts = RequestV2 {
        payer: ctx.accounts.admin.to_account_info(),
        network_state: ctx.accounts.vrf_config.to_account_info(),
        treasury: ctx.accounts.vrf_treasury.to_account_info(),
        request: ctx.accounts.vrf_request.to_account_info(),
        system_program: ctx.accounts.system_program.to_account_info(),
    };
    let cpi_ctx = CpiContext::new(cpi_program, cpi_accounts);
    orao_solana_vrf::cpi::request_v2(cpi_ctx, vrf_seed)?;
    
    round.vrf_seed = vrf_seed;
    round.is_active = false;

    // Note: is_finalized will be set to true when randomness is fulfilled
    // and winners are determined (this should be done in a separate instruction)
    
    msg!("Round #{} ended with {} tickets sold", round.round_number, round.tickets_sold);
    
    // Emit event
    emit!(RoundEndedEvent {
        round_number: round.round_number,
        tickets_sold: round.tickets_sold,
        vrf_seed,
        end_time: clock.unix_timestamp,
    });
    
    Ok(())
}


#[event]
pub struct RoundEndedEvent {
    pub round_number: u64,
    pub tickets_sold: u64,
    pub vrf_seed: [u8; 32],
    pub end_time: i64,
}
