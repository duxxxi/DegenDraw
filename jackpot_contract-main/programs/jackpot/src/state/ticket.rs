use anchor_lang::prelude::*;

/// State for a individual ticket
#[account]
pub struct Ticket {
    pub owner: Pubkey,
    pub is_winner: bool,
    pub round_number: u64,
    pub ticket_number: u64,
    pub bump: u8,
}

impl Ticket {
    pub const LEN: usize = 8 + // discriminator
        32 +   // owner
        1 +    // is_winner
        8 +    // round_number
        8 +    // ticket_number
        1;     // bump

} 