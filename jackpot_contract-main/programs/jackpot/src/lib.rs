#![allow(unexpected_cfgs)]


use anchor_lang::prelude::*;

declare_id!("FCy1dc1TyLgnM1ZGBAQZ1NmqCk1dzsxwWSCD7JRMDK15");

pub mod state;
pub mod instructions;
pub mod errors;

use instructions::*;

#[program]
pub mod jackpot {
    use super::*;

    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        ticket_price: u64,
        tickets_per_round: u64,
        round_duration: i64,
        admin: Pubkey,
        bot: Pubkey,
    ) -> Result<()> {
        instructions::initialize_config::initialize_config_handler(ctx, ticket_price, tickets_per_round, round_duration, admin, bot)
    }

    /// Start a new jackpot round
    pub fn start_round(ctx: Context<StartRound>) -> Result<()> {
        instructions::start_round::start_round_handler(ctx)
    }

    pub fn buy_ticket(ctx: Context<BuyTicket>) -> Result<()> {
        instructions::buy_ticket::buy_ticket_handler(ctx)
    }

    pub fn end_round(ctx: Context<EndRound>, force: [u8; 32]) -> Result<()> {
        instructions::end_round::end_round_handler(ctx, force)
    }

    pub fn finalize_round(ctx: Context<FinalizeRound>) -> Result<()> {
        instructions::finalize_round::finalize_round_handler(ctx)
    }

    pub fn claim_winnings(ctx: Context<ClaimWinnings>) -> Result<()> {
        instructions::claim_winnings::claim_winnings_handler(ctx)
    }

    pub fn update_config(
        ctx: Context<UpdateConfig>,
        ticket_price: Option<u64>,
        tickets_per_round: Option<u64>,
        round_duration: Option<i64>,
        new_admin: Option<Pubkey>,
    ) -> Result<()> {   
        instructions::update_config::update_config_handler(ctx, ticket_price, tickets_per_round, round_duration, new_admin)
    }

    /// Withdraw funds from treasury (admin only)
    pub fn withdraw_treasury(ctx: Context<WithdrawTreasury>, amount: u64) -> Result<()> {
        instructions::withdraw_treasury::withdraw_treasury_handler(ctx, amount)
    }
}

#[derive(Accounts)]
pub struct Initialize {}
