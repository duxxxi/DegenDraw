use anchor_lang::prelude::*;
use crate::state::*;
use crate::errors::*;

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    #[account(
        mut,
        seeds = [Config::SEED_PREFIX],
        bump = config.bump
    )]
    pub config: Account<'info, Config>,
    
    #[account(
        constraint = admin.key() == config.admin @ JackpotError::Unauthorized
    )]
    pub admin: Signer<'info>,
}

pub fn update_config_handler(
    ctx: Context<UpdateConfig>,
    ticket_price: Option<u64>,
    tickets_per_round: Option<u64>,
    round_duration: Option<i64>,
    new_admin: Option<Pubkey>,
) -> Result<()> {
    let config = &mut ctx.accounts.config;
    
    if let Some(price) = ticket_price {
        require!(price > 0, JackpotError::InvalidConfiguration);
        config.ticket_price = price;
        msg!("Updated ticket price to: {} lamports", price);
    }
    
    // Update max tickets per round if provided
    if let Some(tickets_per_round) = tickets_per_round {
        require!(tickets_per_round > 0, JackpotError::InvalidConfiguration);  
        config.tickets_per_round = tickets_per_round;     
        msg!("Updated max tickets per round to: {}", tickets_per_round);
    }

    if let Some(duration) = round_duration {
        require!(duration > 0, JackpotError::InvalidConfiguration);
        config.round_duration = duration;
        msg!("Updated round duration to: {} seconds", duration);
    }
    
    if let Some(admin) = new_admin {
        config.admin = admin;   
        msg!("Updated admin to: {}", admin);
    }

    msg!("Configuration updated successfully");
    
    Ok(())
} 