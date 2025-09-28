use anchor_lang::prelude::*;

/// Global configuration for the jackpot program
#[account]
pub struct Config {
    pub admin: Pubkey,
    pub bot: Pubkey,
    pub ticket_price: u64,
    pub tickets_per_round: u64,
    pub round_duration: i64,
    pub current_round: u64,
    pub treasury_bump: u8,
    pub bump: u8,
}

impl Config {
    pub const LEN: usize = 8 + // discriminator
        32 + // admin
        32 + // bot
        8 +  // ticket_price
        8 +  // tickets_per_round   
        8 +  // round_duration
        8 +  // current_round
        1 +  // treasury_bump
        1;   // bump

    pub const SEED_PREFIX: &'static [u8] = b"config";
    pub const TREASURY_SEED_PREFIX: &'static [u8] = b"treasury";
} 