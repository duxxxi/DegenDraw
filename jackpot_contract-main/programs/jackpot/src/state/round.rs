use anchor_lang::prelude::*;

/// State for a single jackpot round
#[account]
pub struct Round {
    pub round_number: u64,
    pub start_time: i64,
    pub tickets_sold: u64,
    pub ticket_price: u64,
    pub winning_ticket_number: u64,
    pub is_active: bool,
    pub is_finalized: bool,
    pub vrf_seed: [u8; 32],

    pub bump: u8,
}

impl Round {
    pub const LEN: usize = 8 + // discriminator
        8 +    // round_number
        8 +    // start_time
        8 +    // end_time
        8 +    // tickets_sold
        8 +    // ticket_price
        8 +    // winning_ticket_number
        1 +    // is_active
        1 +    // is_finalized
        32 +   // vrf_seed
        1;     // bump

    pub const SEED_PREFIX: &'static [u8] = b"round";



} 