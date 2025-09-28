use anchor_lang::prelude::*;
use crate::state::*;
use crate::errors::*;
use anchor_lang::system_program;


#[derive(Accounts)]
pub struct BuyTicket<'info> {
    #[account(
        seeds = [Config::SEED_PREFIX],
        bump = config.bump
    )]
    pub config: Account<'info, Config>,
    
    #[account(
        mut,
        seeds = [Round::SEED_PREFIX, &config.current_round.to_le_bytes()],
        bump = round.bump,
        constraint = round.is_active @ JackpotError::RoundNotActive
    )]
    pub round: Account<'info, Round>,
    
    #[account(
        init,
        payer = buyer,
        space = Ticket::LEN,
    )]
    pub ticket: Account<'info, Ticket>,
    
    /// CHECK: Treasury PDA to receive ticket payment
    #[account(
        mut,
        seeds = [Config::TREASURY_SEED_PREFIX, &config.key().to_bytes()],
        bump = config.treasury_bump
    )]
    pub treasury: AccountInfo<'info>,
    
    #[account(mut)]
    pub buyer: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

pub fn buy_ticket_handler(ctx: Context<BuyTicket>) -> Result<()> {
    let config = &ctx.accounts.config;
    let round = &mut ctx.accounts.round;
    let ticket = &mut ctx.accounts.ticket;
    let buyer = &ctx.accounts.buyer;
    
    // Check if tickets are still available
    require!(
        round.tickets_sold < config.tickets_per_round,
        JackpotError::MaxTicketsReached
    );
    
    // Increment tickets sold
    round.tickets_sold += 1;
    
    // Initialize ticket
    ticket.owner = buyer.key();
    ticket.round_number = round.round_number;
    ticket.ticket_number = round.tickets_sold;
    ticket.is_winner = false;

    
    let transfer_instruction = system_program::Transfer {
        from: buyer.to_account_info(),
        to: ctx.accounts.treasury.to_account_info(),
    };
    
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.treasury.to_account_info(),
            transfer_instruction,
        ),
        config.ticket_price,
    )?;
    
    msg!("Ticket #{} purchased for round #{}", ticket.ticket_number, round.round_number);
    
    Ok(())
}
