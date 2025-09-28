use anchor_lang::prelude::*;

#[error_code]
pub enum JackpotError {
    #[msg("Unauthorized: Only admin can perform this action")]
    Unauthorized,

    #[msg("Invalid number count: Must select exactly 6 numbers")]
    InvalidNumberCount,

    #[msg("Round not active: Cannot buy tickets for inactive round")]
    RoundNotActive,

    #[msg("Max tickets reached: Maximum tickets per round has been reached")]
    MaxTicketsReached,

    #[msg("Invalid configuration: Configuration values are invalid")]
    InvalidConfiguration,

    #[msg("Math overflow: Calculation resulted in overflow")]
    MathOverflow,

    #[msg("Round already finalized: Cannot end an already finalized round")]
    RoundAlreadyFinalized,
    
    #[msg("Round still active: Cannot claim winnings from active round")]
    RoundStillActive,
    
    #[msg("Round not finalized: Round must be finalized to claim winnings")]
    RoundNotFinalized,
    
    #[msg("Not ticket owner: You are not the owner of this ticket")]
    NotTicketOwner,
    
    #[msg("Not winner: This ticket is not a winner")]
    NotWinner,

    #[msg("Not enough tickets sold")]
    NotEnoughTicketsSold,

    #[msg("Already claimed: This ticket has already been claimed")]
    AlreadyClaimed,

    #[msg("No tickets sold: Cannot finalize round without any tickets sold")]
    NoTicketsSold,

    #[msg("Invalid randomness account: Cannot deserialize VRF randomness account")]
    InvalidRandomnessAccount,
    
    #[msg("Randomness not fulfilled: VRF randomness has not been fulfilled yet")]
    RandomnessNotFulfilled,
    
    #[msg("Round already active: Cannot finalize an active round")]
    RoundAlreadyActive,
    
    #[msg("Insufficient treasury funds: Treasury does not have enough funds")]
    InsufficientTreasuryFunds,

    #[msg("Wrong round: This ticket is not from the current round")]
    WrongRound,
} 