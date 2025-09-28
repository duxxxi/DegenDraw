use anchor_lang::prelude::*;
use crate::state::Config;
use crate::errors::JackpotError;
use anchor_lang::solana_program::system_instruction;
use anchor_lang::solana_program::program::invoke_signed;
use anchor_lang::solana_program::rent::Rent;

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(
        init,
        payer = admin,
        space = Config::LEN,
        seeds = [Config::SEED_PREFIX],
        bump
    )]
    pub config: Account<'info, Config>,
    /// CHECK: 123
    #[account(
        mut,
        seeds = [Config::TREASURY_SEED_PREFIX, &config.key().to_bytes()],
        bump
    )]
    pub treasury: UncheckedAccount<'info>,
    
    #[account(mut)]
    pub admin: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

pub fn initialize_config_handler(
    ctx: Context<InitializeConfig>,
    ticket_price: u64,
    tickets_per_round: u64,
    round_duration: i64,
    admin: Pubkey,
    bot: Pubkey,
) -> Result<()> {
    let config = &mut ctx.accounts.config;
    
    require!(ticket_price > 0, JackpotError::InvalidConfiguration);
    require!(tickets_per_round > 0, JackpotError::InvalidConfiguration);
    require!(round_duration > 0, JackpotError::InvalidConfiguration);
    
    config.admin = admin;
    config.bot = bot;
    config.ticket_price = ticket_price;
    config.tickets_per_round = tickets_per_round;
    config.round_duration = round_duration;
    config.current_round = 0;
    config.treasury_bump = ctx.bumps.treasury;
    config.bump = ctx.bumps.config;
    

    let rent = Rent::get()?;
    let lamports = rent.minimum_balance(0); // или больше, если хочешь

    let treasury_seeds = &[
        Config::TREASURY_SEED_PREFIX,
        &config.key().to_bytes(),
        &[ctx.bumps.treasury],
    ];

    invoke_signed(
        &system_instruction::create_account(
            &ctx.accounts.admin.key(),
            &ctx.accounts.treasury.key(),
            lamports,
            0,
            &System::id(),
        ),
        &[
            ctx.accounts.admin.to_account_info(),
            ctx.accounts.treasury.to_account_info(),
            ctx.accounts.system_program.to_account_info(),
        ],
        &[treasury_seeds],
    )?;

    msg!("Jackpot program initialized successfully");
    msg!("Treasury PDA: {}", ctx.accounts.treasury.key());
    
    Ok(())
} 