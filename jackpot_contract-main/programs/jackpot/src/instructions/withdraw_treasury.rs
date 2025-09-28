use anchor_lang::prelude::*;
use crate::state::*;
use crate::errors::*;

#[derive(Accounts)]
pub struct WithdrawTreasury<'info> {
    #[account(
        seeds = [Config::SEED_PREFIX],
        bump = config.bump
    )]
    pub config: Account<'info, Config>,
    
    /// CHECK: Treasury PDA to withdraw from
    #[account(
        mut,
        seeds = [Config::TREASURY_SEED_PREFIX, &config.key().to_bytes()],
        bump = config.treasury_bump
    )]
    pub treasury: AccountInfo<'info>,
    
    /// Admin account to receive the funds
    #[account(
        mut,
        constraint = admin.key() == config.admin @ JackpotError::Unauthorized
    )]
    pub admin: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

pub fn withdraw_treasury_handler(ctx: Context<WithdrawTreasury>, amount: u64) -> Result<()> {
    let config = &ctx.accounts.config;
    
    let treasury_balance = ctx.accounts.treasury.lamports();
    require!(treasury_balance >= amount, JackpotError::InsufficientTreasuryFunds);
    
    let treasury_seeds = &[
        Config::TREASURY_SEED_PREFIX,
        &config.key().to_bytes(),
        &[config.treasury_bump],
    ];
    let treasury_signer = &[&treasury_seeds[..]];
    
    let transfer_cpi = anchor_lang::solana_program::system_instruction::transfer(
        &ctx.accounts.treasury.key(),
        &ctx.accounts.admin.key(),
        amount,
    );
    
    anchor_lang::solana_program::program::invoke_signed(
        &transfer_cpi,
        &[
            ctx.accounts.treasury.to_account_info(),
            ctx.accounts.admin.to_account_info(),
            ctx.accounts.system_program.to_account_info(),
        ],
        treasury_signer,
    )?;
        
    Ok(())
} 