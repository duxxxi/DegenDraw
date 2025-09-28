use anchor_lang::prelude::*;
use crate::state::*;
use crate::errors::*;

#[derive(Accounts)]
pub struct ClaimWinnings<'info> {
    #[account(
        seeds = [Config::SEED_PREFIX],
        bump = config.bump
    )]
    pub config: Account<'info, Config>,
    
    #[account(
        seeds = [Round::SEED_PREFIX, &round.round_number.to_le_bytes()],
        bump = round.bump,
        constraint = !round.is_active @ JackpotError::RoundStillActive,
        constraint = round.is_finalized @ JackpotError::RoundNotFinalized
    )]
    pub round: Account<'info, Round>,
    
    #[account(
        mut,
        constraint = ticket.owner == winner.key() @ JackpotError::NotTicketOwner,
        constraint = ticket.round_number == round.round_number @ JackpotError::WrongRound,
        constraint = ticket.ticket_number == round.winning_ticket_number @ JackpotError::NotWinner,
        constraint = ticket.is_winner == false @ JackpotError::AlreadyClaimed   
    )]
    pub ticket: Account<'info, Ticket>,
    
    #[account(mut)]
    pub winner: SystemAccount<'info>,
    
    #[account(mut)]
    pub sender: Signer<'info>,
    
    /// CHECK: Treasury PDA to send winnings from
    #[account(
        mut,
        seeds = [Config::TREASURY_SEED_PREFIX, &config.key().to_bytes()],
        bump = config.treasury_bump
    )]
    pub treasury: AccountInfo<'info>,

    
    pub system_program: Program<'info, System>,
}

pub fn claim_winnings_handler(ctx: Context<ClaimWinnings>) -> Result<()> {
    let round = &ctx.accounts.round;
    let ticket = &mut ctx.accounts.ticket;
    let config = &ctx.accounts.config;
    

    
    let winning_amount = round.ticket_price
        .checked_mul(round.tickets_sold.checked_sub(1).unwrap_or(1))
        .ok_or(JackpotError::MathOverflow)?;
    
    ticket.is_winner = true;
    
    let treasury_seeds = &[
        Config::TREASURY_SEED_PREFIX,
        &config.key().to_bytes(),
        &[config.treasury_bump],
    ];
    let treasury_signer = &[&treasury_seeds[..]];
    
    let transfer_cpi = anchor_lang::solana_program::system_instruction::transfer(
        &ctx.accounts.treasury.key(),
        &ctx.accounts.winner.key(),
        winning_amount,
    );
    
    anchor_lang::solana_program::program::invoke_signed(
        &transfer_cpi,
        &[
            ctx.accounts.treasury.to_account_info(),
            ctx.accounts.winner.to_account_info(),
            ctx.accounts.system_program.to_account_info(),
        ],
        treasury_signer,
    )?;
    
    msg!("Winnings claimed: {} lamports for ticket #{}", winning_amount, ticket.ticket_number);
    

    Ok(())
}
